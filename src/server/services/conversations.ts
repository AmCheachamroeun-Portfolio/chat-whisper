import 'server-only';
import { directConversationId } from '@/lib/constants';
import { ApiError, forbidden, notFound } from '../errors';
import { adminDb, adminRtdb } from '../firebase-admin';
import { drainMirrorRepairs, sameMembers, syncMembership } from '../mirror';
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
  await drainMirrorRepairs();
  return { conversationId: cid };
}

/**
 * Brings the Realtime Database mirror for the caller back in line with Firestore,
 * granting what is missing and revoking anything left over. Conversations that
 * already match are not rewritten.
 */
export async function repairMirror(uid: string) {
  const [conversations, blocks, mirroredBlocks] = await Promise.all([
    adminDb().collection('conversations').where('memberIds', 'array-contains', uid)
      .orderBy('lastActivityAt', 'desc').limit(100).get(),
    adminDb().collection('users').doc(uid).collection('blockedUsers').limit(200).get(),
    adminRtdb().ref(`blocks/${uid}`).get(),
  ]);

  const blocked = new Set(blocks.docs.map((b) => b.id));
  const blockUpdates: Record<string, true | null> = {};
  const mirrored = new Set(Object.keys(mirroredBlocks.val() ?? {}));
  for (const id of mirrored) if (!blocked.has(id)) blockUpdates[`blocks/${uid}/${id}`] = null;
  for (const id of blocked) if (!mirrored.has(id)) blockUpdates[`blocks/${uid}/${id}`] = true;
  if (Object.keys(blockUpdates).length) await adminRtdb().ref().update(blockUpdates);

  await Promise.all(conversations.docs.map(async (c) => {
    const ids: string[] = c.data().memberIds;
    const have = Object.keys((await adminRtdb().ref(`members/${c.id}`).get()).val() ?? {});
    if (!sameMembers(have, ids)) await syncMembership(c.id, have, ids);
  }));
  await drainMirrorRepairs();
}
