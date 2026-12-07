import 'server-only';
import type { QueryDocumentSnapshot } from 'firebase-admin/firestore';
import { directConversationId, SAVED_NAME, savedConversationId } from '@/lib/constants';
import { ApiError, forbidden, notFound } from '../errors';
import { adminDb, adminRtdb } from '../firebase-admin';
import { drainMirrorRepairs, sameMembers, syncMembership } from '../mirror';
import {
  blockRef, contactRef, conversationRef, newConversation, newMember, newReadState, profileRef, readStateRef,
  requiresRequest, userRef,
} from './shared';

/** The deterministic ID makes a second conversation between two people impossible. */
export async function openDirectConversation(uid: string, peerId: string) {
  if (uid === peerId) throw new ApiError(400, "You can't start a conversation with yourself.", 'invalid');
  const cid = directConversationId(uid, peerId);
  const ref = conversationRef(cid);
  const members = [uid, peerId].sort();

  await adminDb().runTransaction(async (tx) => {
    const [existing, me, peer, iBlocked, theyBlocked, peerAccount, peerContact] = await tx.getAll(
      ref, profileRef(uid), profileRef(peerId), blockRef(uid, peerId), blockRef(peerId, uid),
      userRef(peerId), contactRef(peerId, uid),
    );
    if (existing!.exists) return;
    if (!me!.exists || !peer!.exists) throw notFound('That person is not available.');
    // Deliberately does not reveal who blocked whom.
    if (iBlocked!.exists || theyBlocked!.exists) throw forbidden("You can't start a conversation with this person.");
    // Existing conversations returned above are never affected by this setting.
    if (requiresRequest(peerAccount!.data(), peerContact!.exists)) {
      throw new ApiError(403, 'This person only starts new chats with their contacts. Send them a request first.', 'request_required');
    }
    tx.create(ref, newConversation({ type: 'direct', memberIds: members, createdBy: uid }));
    for (const id of members) {
      tx.create(ref.collection('members').doc(id), newMember(id, 'member'));
      tx.create(readStateRef(id, cid), newReadState());
    }
  });
  await syncMembership(cid, [], members);
  await drainMirrorRepairs();
  return { conversationId: cid };
}

/**
 * A private conversation with only yourself, for notes, links and forwarded
 * messages. The ID is derived from your own, so there can only ever be one.
 */
export async function openSavedConversation(uid: string) {
  const cid = savedConversationId(uid);
  const ref = conversationRef(cid);
  const created = await adminDb().runTransaction(async (tx) => {
    const [existing, me] = await tx.getAll(ref, profileRef(uid));
    if (existing!.exists) return false;
    if (!me!.exists) throw notFound('Finish setting up your profile first.');
    tx.create(ref, newConversation({ type: 'saved', memberIds: [uid], createdBy: uid, name: SAVED_NAME }));
    tx.create(ref.collection('members').doc(uid), newMember(uid, 'member'));
    tx.create(readStateRef(uid, cid), newReadState());
    return true;
  });
  // Typing state is not used here, but the mirror keeps every conversation consistent.
  if (created) await syncMembership(cid, [], [uid]);
  return { conversationId: cid };
}

const BLOCK_PAGE = 500;

/** Everyone this person has blocked. A partial list would make real blocks look left over. */
async function blockedBy(uid: string): Promise<Set<string>> {
  const ids = new Set<string>();
  let last: QueryDocumentSnapshot | undefined;
  for (;;) {
    const list = userRef(uid).collection('blockedUsers');
    const page = await (last ? list.startAfter(last) : list).limit(BLOCK_PAGE).get();
    page.docs.forEach((d) => ids.add(d.id));
    if (page.size < BLOCK_PAGE) return ids;
    last = page.docs.at(-1);
  }
}

/**
 * Brings the Realtime Database mirror for the caller back in line with Firestore,
 * granting what is missing and revoking anything left over. Conversations that
 * already match are not rewritten.
 */
export async function repairMirror(uid: string) {
  const [conversations, blocked, mirroredBlocks] = await Promise.all([
    adminDb().collection('conversations').where('memberIds', 'array-contains', uid)
      .orderBy('lastActivityAt', 'desc').limit(100).get(),
    blockedBy(uid),
    adminRtdb().ref(`blocks/${uid}`).get(),
  ]);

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
