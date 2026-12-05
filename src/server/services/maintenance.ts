import 'server-only';
import { FieldValue, Timestamp, type QueryDocumentSnapshot } from 'firebase-admin/firestore';
import { adminDb } from '../firebase-admin';
import { conversationRef, readStateRef, userRef } from './shared';

const CHUNK = 100;

/**
 * Read positions once lived in member records, which every member can read. The app
 * moves them as conversations are loaded; this finishes the job for conversations
 * too old to be in anyone's list. Safe to repeat.
 */
export async function scrubReadPositions(uid: string): Promise<{ moved: number }> {
  const members = await adminDb().collectionGroup('members').where('uid', '==', uid).limit(500).get();
  const old = members.docs.filter((d) => 'readCount' in d.data() || 'lastReadAt' in d.data());
  for (let from = 0; from < old.length; from += CHUNK) {
    await moveChunk(uid, old.slice(from, from + CHUNK));
  }
  return { moved: old.length };
}

async function moveChunk(uid: string, members: QueryDocumentSnapshot[]) {
  const ids = members.map((d) => d.ref.parent.parent!.id);
  await adminDb().runTransaction(async (tx) => {
    const [conversations, states] = await Promise.all([
      tx.getAll(...ids.map(conversationRef)),
      tx.getAll(...ids.map((cid) => readStateRef(uid, cid))),
    ]);
    members.forEach((member, i) => {
      const data = member.data();
      const count = conversations[i]!.data()?.messageCount;
      if (!states[i]!.exists && typeof count === 'number') {
        tx.create(readStateRef(uid, ids[i]!), {
          readCount: Math.min(typeof data.readCount === 'number' ? data.readCount : count, count),
          lastReadAt: data.lastReadAt instanceof Timestamp ? data.lastReadAt : Timestamp.fromMillis(0),
        });
      }
      tx.update(member.ref, { readCount: FieldValue.delete(), lastReadAt: FieldValue.delete() });
    });
  });
}

/**
 * Removes the "read up to" marks a person shared before turning read receipts off.
 * The rules already refuse new ones; this clears what was left behind. Acts only
 * while the saved preference is off, so it can't be used to the contrary.
 */
export async function removeReceipts(uid: string): Promise<{ shared: boolean; removed: number }> {
  if ((await userRef(uid).get()).data()?.preferences?.readReceipts !== false) return { shared: true, removed: 0 };
  const conversations = await adminDb().collection('conversations').where('memberIds', 'array-contains', uid)
    .orderBy('lastActivityAt', 'desc').limit(500).select().get();
  let removed = 0;
  for (let from = 0; from < conversations.size; from += CHUNK) {
    const refs = conversations.docs.slice(from, from + CHUNK).map((d) => d.ref.collection('receipts').doc(uid));
    const found = (await adminDb().getAll(...refs)).filter((s) => s.exists);
    if (!found.length) continue;
    const batch = adminDb().batch();
    found.forEach((s) => batch.delete(s.ref));
    await batch.commit();
    removed += found.length;
  }
  return { shared: false, removed };
}
