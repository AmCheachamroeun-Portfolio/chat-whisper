import 'server-only';
import { createHash } from 'node:crypto';
import { FieldValue } from 'firebase-admin/firestore';
import type { z } from 'zod';
import { LIMITS } from '@/lib/constants';
import type { reportSchema } from '@/lib/validation/schemas';
import { ApiError, forbidden, notFound } from '../errors';
import { adminDb } from '../firebase-admin';
import { conversationRef, profileRef } from './shared';

const col = () => adminDb().collection('reports');

/**
 * One report per reporter and target: the ID is derived from both, so repeating a
 * report changes nothing. Only the reported message or public profile is copied,
 * never the surrounding conversation.
 */
export async function fileReport(uid: string, input: z.output<typeof reportSchema>): Promise<{ status: 'received' | 'already' }> {
  if (input.userId === uid) throw new ApiError(400, "You can't report yourself.", 'invalid');
  const target = input.targetType === 'message' ? `${input.conversationId}/${input.messageId}` : input.userId;
  const ref = col().doc(createHash('sha256').update(`${uid}|${input.targetType}|${target}`).digest('hex'));

  return adminDb().runTransaction(async (tx) => {
    if ((await tx.get(ref)).exists) return { status: 'already' as const };
    const profile = (await tx.get(profileRef(input.userId))).data();
    let evidence: Record<string, unknown>;
    if (input.targetType === 'message') {
      const conversation = conversationRef(input.conversationId);
      const [parent, snapshot] = await tx.getAll(conversation, conversation.collection('messages').doc(input.messageId));
      // The same answer whether the conversation is missing or simply not yours.
      if (!parent!.data()?.memberIds.includes(uid)) throw forbidden();
      const message = snapshot!.data();
      if (!message || message.type === 'system' || message.senderId !== input.userId) throw notFound('Message not found.');
      evidence = {
        conversationId: input.conversationId,
        messageId: input.messageId,
        conversationType: parent!.data()!.type,
        message: {
          type: message.type,
          text: String(message.text ?? '').slice(0, LIMITS.messageLength),
          attachmentName: message.attachment?.name ?? null,
          sentAt: message.createdAt ?? null,
          deleted: !!message.deletedAt,
        },
      };
    } else {
      if (!profile) throw notFound('That person is not available.');
      evidence = { profile: { username: profile.username, displayName: profile.displayName, bio: profile.bio ?? '' } };
    }
    tx.create(ref, {
      reporterId: uid,
      targetType: input.targetType,
      targetUserId: input.userId,
      targetUsername: profile?.username ?? null,
      reason: input.reason,
      details: input.details,
      ...evidence,
      status: 'open',
      createdAt: FieldValue.serverTimestamp(),
    });
    return { status: 'received' as const };
  });
}

/** Account deletion removes what the person filed. Reports about them stay until reviewed. */
export async function deleteReportsBy(uid: string) {
  for (;;) {
    const page = await col().where('reporterId', '==', uid).limit(200).get();
    if (page.empty) return;
    const batch = adminDb().batch();
    page.docs.forEach((d) => batch.delete(d.ref));
    await batch.commit();
  }
}
