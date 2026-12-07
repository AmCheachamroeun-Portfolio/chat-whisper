import 'server-only';
import { FieldValue, Timestamp, type DocumentReference } from 'firebase-admin/firestore';
import type { z } from 'zod';
import { storedPreview } from '@/features/chat/model';
import { DELETED_PREVIEW } from '@/lib/constants';
import { canModerateMessage, canPinMessages, canSendMessages } from '@/features/groups/permissions';
import type { forwardMessageSchema } from '@/lib/validation/schemas';
import { LIMITS } from '@/lib/constants';
import { ApiError, forbidden, notFound } from '../errors';
import { adminDb } from '../firebase-admin';
import { releaseMedia } from './media';
import { advanceIfCaughtUp, conversationRef, readStateRef } from './shared';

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
    const attached = message.attachment?.mediaId as string | undefined;
    const fileRef = attached ? adminDb().collection('media').doc(attached) : null;
    const owned = fileRef ? (await tx.get(fileRef)).data()?.conversationId === cid : false;
    tx.update(messageRef, {
      text: '', attachment: null, replyTo: null, reactions: {}, deletedAt: FieldValue.serverTimestamp(),
    });
    // Refused from this moment, even if the removal below never runs: once the message
    // is gone, nothing else would remember that its file still has to go.
    if (owned) tx.update(fileRef!, { status: 'retiring' });
    const patch: Record<string, unknown> = {};
    if (conversation.lastMessage?.id === mid) patch['lastMessage.text'] = DELETED_PREVIEW;
    // A deleted message cannot stay pinned.
    const pins = (conversation.pins ?? []) as Array<{ messageId: string }>;
    if (pins.some((p) => p.messageId === mid)) patch.pins = pins.filter((p) => p.messageId !== mid);
    if (Object.keys(patch).length) tx.update(ref, patch);
    return owned ? attached! : null;
  });
  // Both are attempted: a failure in one must not skip the other.
  const outcomes = await Promise.allSettled([scrubReplyPreviews(ref, mid), mediaId ? releaseMedia(mediaId) : null]);
  const failure = outcomes.find((o) => o.status === 'rejected');
  if (failure) throw failure.reason;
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
      const [from, original, to, existing, sender, senderRead] = await tx.getAll(
        source, source.collection('messages').doc(input.messageId), ref, messageRef,
        ref.collection('members').doc(uid), readStateRef(uid, target.conversationId),
      );
      if (!from!.data()?.memberIds.includes(uid) || !to!.data()?.memberIds.includes(uid)) throw forbidden();
      const destination = to!.data()!;
      if (destination.locked || (destination.type === 'group'
        && !canSendMessages(sender!.data()?.role ?? 'member', destination.permissions))) {
        throw forbidden("You can't send messages in that conversation.");
      }
      const message = original!.data();
      if (!message || message.deletedAt || message.type === 'system') throw notFound('That message is no longer available.');
      if (existing!.exists) {
        if (existing!.data()!.senderId !== uid) throw new ApiError(409, 'Message already exists.');
        return; // idempotent retry
      }

      let attachment = message.attachment;
      if (attachment) {
        const record = await tx.get(adminDb().collection('media').doc(attachment.mediaId));
        const file = record.data();
        // A file that is unfinished or being removed can't be passed on.
        if (file?.conversationId !== input.sourceConversationId || file.status !== 'ready') {
          throw notFound('That file is no longer available.');
        }
        const copy = adminDb().collection('media').doc();
        tx.create(copy, { ...file, ownerId: uid, conversationId: target.conversationId });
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
          text: storedPreview(message.type, message.text, attachment?.name),
        },
        messageCount: FieldValue.increment(1),
        lastActivityAt: FieldValue.serverTimestamp(),
      });
      advanceIfCaughtUp(
        tx, readStateRef(uid, target.conversationId), senderRead!.data(), sender!.data(),
        (to!.data()!.messageCount as number) ?? 0, 1,
      );
    });
  }
}

/**
 * Pins or unpins a message. Done on the server so the rule "who may pin" lives in
 * one place and the list of pins can never be written by a client.
 * Only the message's ID is stored: what people see is always read from the message
 * itself, so an edit or deletion shows up and a pin can't carry misleading words.
 */
export async function setPinned(uid: string, cid: string, mid: string, pinned: boolean) {
  const ref = conversationRef(cid);
  await adminDb().runTransaction(async (tx) => {
    const [conversationSnap, memberSnap, messageSnap] = await tx.getAll(
      ref, ref.collection('members').doc(uid), ref.collection('messages').doc(mid),
    );
    const conversation = conversationSnap!.data();
    if (!conversation?.memberIds.includes(uid) || !memberSnap!.exists) throw forbidden();
    if (conversation.locked) throw forbidden("You can't change this conversation.");
    if (conversation.type === 'group' && !canPinMessages(memberSnap!.data()!.role, conversation.permissions)) {
      throw forbidden('Only group owners and admins can pin messages.');
    }
    const pins = ((conversation.pins ?? []) as Array<{ messageId: string; pinnedBy: string; pinnedAt: unknown }>);
    const already = pins.some((p) => p.messageId === mid);
    if (!pinned) {
      if (already) tx.update(ref, { pins: pins.filter((p) => p.messageId !== mid) });
      return;
    }
    if (already) return;
    const message = messageSnap!.data();
    if (!message || message.deletedAt || message.type === 'system') throw notFound('That message is no longer available.');
    if (pins.length >= LIMITS.pins) {
      throw new ApiError(409, `You can pin up to ${LIMITS.pins} messages. Unpin one first.`, 'too_many_pins');
    }
    tx.update(ref, { pins: [{ messageId: mid, pinnedBy: uid, pinnedAt: Timestamp.now() }, ...pins] });
  });
}
