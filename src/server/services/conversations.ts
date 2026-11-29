import 'server-only';
import { directConversationId } from '@/lib/constants';
import { ApiError, forbidden, notFound } from '../errors';
import { adminDb, adminRtdb } from '../firebase-admin';
import { mirrorUpdates, syncMembership } from '../mirror';
import { blockRef, conversationRef, newConversation, newMember, profileRef } from './shared';

/** The deterministic ID makes a second conversation between two people impossible. */
export async function openDirectConversation(uid: string, peerId: string) {
  if (uid === peerId) throw new ApiError(400, "You can't start a conversation with yourself.", 'invalid');
  const cid = directConversationId(uid, peerId);
  const ref = conversationRef(cid);
  const members = [uid, peerId].sort();

  await adminDb().runTransaction(async (tx) => {
    const [existing, me, peer, iBlocked, theyBlocked] = await tx.getAll(
      ref, profileRef(uid), profileRef(peerId), blockRef(uid, peerId), blockRef(peerId, uid),
    );
    if (existing!.exists) return;
    if (!me!.exists || !peer!.exists) throw notFound('That person is not available.');
    // Deliberately does not reveal who blocked whom.
    if (iBlocked!.exists || theyBlocked!.exists) throw forbidden("You can't start a conversation with this person.");
    tx.create(ref, newConversation({ type: 'direct', memberIds: members, createdBy: uid }));
    for (const id of members) tx.create(ref.collection('members').doc(id), newMember(id, 'member'));
  });
  await syncMembership(cid, [], members);
  return { conversationId: cid };
}

/** Rebuilds the Realtime Database mirror for the caller's conversations and blocks. */
export async function repairMirror(uid: string) {
  const [conversations, blocks] = await Promise.all([
    adminDb().collection('conversations').where('memberIds', 'array-contains', uid)
      .orderBy('lastActivityAt', 'desc').limit(100).get(),
    adminDb().collection('users').doc(uid).collection('blockedUsers').limit(200).get(),
  ]);
  const updates: Record<string, true | null> = {};
  for (const c of conversations.docs) {
    const ids: string[] = c.data().memberIds;
    Object.assign(updates, mirrorUpdates(c.id, ids, ids));
  }
  for (const b of blocks.docs) updates[`blocks/${uid}/${b.id}`] = true;
  if (Object.keys(updates).length) await adminRtdb().ref().update(updates);
}
