import 'server-only';
import { FieldValue, type DocumentReference } from 'firebase-admin/firestore';
import type { z } from 'zod';
import { previewText } from '@/features/chat/model';
import { DELETED_PREVIEW } from '@/lib/constants';
import { canModerateMessage } from '@/features/groups/permissions';
import type { forwardMessageSchema } from '@/lib/validation/schemas';
import { ApiError, forbidden, notFound } from '../errors';
import { adminDb } from '../firebase-admin';
import { releaseMedia } from './media';
import { advanceIfCaughtUp, conversationRef } from './shared';

/** Soft delete: content is erased, a tombstone keeps ordering and replies stable. */
export async function deleteMessage(uid: string, cid: string, mid: string) {
  const ref = conversationRef(cid);
  const messageRef = ref.collection('messages').doc(mid);
  const mediaId = await adminDb().runTransaction(async (tx) => {
    const [conversationSnap, messageSnap, actorSnap] = await tx.getAll(ref, messageRef, ref.collection('members').doc(uid));
    const conversation = conversationSnap!.data();
    if (!conversation?.memberIds.includes(uid)) throw forbidden();
    const message = messageSnap!.data();
    if (!message || message.type === 'system') throw notFound('Message not found.');
    // A repeated request still finishes the clean-up below.
    if (message.deletedAt) return null;

    if (message.senderId !== uid) {
      const sender = await tx.get(ref.collection('members').doc(message.senderId));
      const allowed =
        conversation.type === 'group' &&
        canModerateMessage(actorSnap!.data()?.role ?? 'member', sender.data()?.role ?? null);
      if (!allowed) throw forbidden('You can only delete your own messages.');
    }
    tx.update(messageRef, {
      text: '', attachment: null, replyTo: null, reactions: {}, deletedAt: FieldValue.serverTimestamp(),
    });
    if (conversation.lastMessage?.id === mid) tx.update(ref, { 'lastMessage.text': DELETED_PREVIEW });
    return (message.attachment?.mediaId as string | undefined) ?? null;
  });
  await scrubReplyPreviews(ref, mid);
  if (mediaId) await releaseMedia(mediaId);
}

/** Replies carry a copy of the quoted words; those copies must go when the original does. */
async function scrubReplyPreviews(conversation: DocumentReference, mid: string) {
  const replies = await conversation.collection('messages').where('replyTo.id', '==', mid).get();
  const stale = replies.docs.filter((d) => d.data().replyTo?.preview !== DELETED_PREVIEW);
  // Firestore accepts at most 500 writes in one batch.
  for (let from = 0; from < stale.length; from += 400) {
    const batch = adminDb().batch();
    for (const reply of stale.slice(from, from + 400)) batch.update(reply.ref, { 'replyTo.preview': DELETED_PREVIEW });
    await batch.commit();
  }
}

/**
 * Forwarding runs on the server so that access to a shared file is granted
 * to the target conversation only after both memberships are verified.
 */
export async function forwardMessage(uid: string, input: z.output<typeof forwardMessageSchema>) {
  const source = conversationRef(input.sourceConversationId);
  for (const target of input.targets) {
    const ref = conversationRef(target.conversationId);
    const messageRef = ref.collection('messages').doc(target.messageId);
    await adminDb().runTransaction(async (tx) => {
      const memberRef = ref.collection('members').doc(uid);
      const [from, original, to, existing, sender] = await tx.getAll(
        source, source.collection('messages').doc(input.messageId), ref, messageRef, memberRef,
      );
      if (!from!.data()?.memberIds.includes(uid) || !to!.data()?.memberIds.includes(uid)) throw forbidden();
      if (to!.data()!.locked) throw forbidden("You can't send messages in that conversation.");
      const message = original!.data();
      if (!message || message.deletedAt || message.type === 'system') throw notFound('That message is no longer available.');
      if (existing!.exists) {
        if (existing!.data()!.senderId !== uid) throw new ApiError(409, 'Message already exists.');
        return; // idempotent retry
      }

      let attachment = message.attachment;
      if (attachment) {
        const record = await tx.get(adminDb().collection('media').doc(attachment.mediaId));
        if (record.data()?.conversationId !== input.sourceConversationId) throw notFound('That file is no longer available.');
        const copy = adminDb().collection('media').doc();
        tx.create(copy, { ...record.data(), ownerId: uid, conversationId: target.conversationId });
        attachment = { ...attachment, mediaId: copy.id };
      }
      tx.create(messageRef, {
        senderId: uid, type: message.type, text: message.text,
        createdAt: FieldValue.serverTimestamp(), editedAt: null, deletedAt: null,
        replyTo: null, forwarded: true, attachment, reactions: {},
      });
      tx.update(ref, {
        lastMessage: {
          id: target.messageId, senderId: uid, type: message.type,
          text: previewText(message.type, message.text, attachment?.name),
        },
        messageCount: FieldValue.increment(1),
        lastActivityAt: FieldValue.serverTimestamp(),
      });
      advanceIfCaughtUp(tx, memberRef, sender!.data(), (to!.data()!.messageCount as number) ?? 0, 1);
    });
  }
}
