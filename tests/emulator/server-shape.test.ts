/**
 * The real server services writing real data, read and written back by the signed-in browser
 * under the real security rules. This is the contract that older hosted rules broke: the
 * server creates conversations, members and read positions in one shape, and the rules must
 * accept the browser's next steps. Run with `npm run test:rules`.
 */
import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import {
  collection, doc, endAt, getDoc, getDocs, increment, limit, orderBy, query, serverTimestamp, startAt, updateDoc, where, writeBatch, type Firestore,
} from 'firebase/firestore';
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { directConversationId } from '@/lib/constants';
import { adminDb } from '@/server/firebase-admin';
import { openDirectConversation } from '@/server/services/conversations';
import { createProfile, settleProfileDefaults } from '@/server/services/profiles';
import { acceptRequest, cancelRequest, declineRequest, sendRequest } from '@/server/services/requests';

vi.mock('@/server/cloudinary', () => ({ cloudinaryClient: () => ({ sdk: {}, env: {} }) }));

let env: RulesTestEnvironment;
const as = (uid: string) => env.authenticatedContext(uid, { email_verified: true }).firestore() as unknown as Firestore;
const person = (uid: string) => createProfile(uid, `${uid}@example.com`, { username: uid, displayName: uid, bio: '' });
const onlyContacts = (uid: string) => adminDb().doc(`users/${uid}`).set({ preferences: { whoCanMessage: 'contacts' } }, { merge: true });

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-chatwhisper',
    firestore: { rules: readFileSync('firestore.rules', 'utf8'), host: '127.0.0.1', port: 8080 },
  });
});
afterAll(() => env?.cleanup());

beforeEach(async () => {
  await fetch(`http://${process.env.FIRESTORE_EMULATOR_HOST}/emulator/v1/projects/demo-chatwhisper/databases/(default)/documents`, { method: 'DELETE' });
  await Promise.all(['alice', 'bob', 'cara'].map(person));
});

/** The browser's send: message, conversation summary, send time and read position in one batch. */
function sendFrom(db: Firestore, uid: string, cid: string, id: string, text: string) {
  const batch = writeBatch(db);
  batch.set(doc(db, 'conversations', cid, 'messages', id), {
    senderId: uid, type: 'text', text, createdAt: serverTimestamp(), editedAt: null, deletedAt: null,
    replyTo: null, forwarded: false, attachment: null, reactions: {},
  });
  batch.update(doc(db, 'conversations', cid), {
    lastMessage: { id, senderId: uid, type: 'text', text }, lastActivityAt: serverTimestamp(), messageCount: increment(1),
  });
  batch.update(doc(db, 'conversations', cid, 'members', uid), { lastSentAt: serverTimestamp() });
  batch.set(doc(db, 'users', uid, 'readStates', cid), { lastReadAt: serverTimestamp(), readCount: increment(1) }, { merge: true });
  return batch.commit();
}

describe('a conversation the server just created', () => {
  it('lets both people list it, load their read positions and send the first message', async () => {
    const { conversationId: cid } = await openDirectConversation('alice', 'bob');
    for (const uid of ['alice', 'bob']) {
      const db = as(uid);
      const mine = await assertSucceeds(getDocs(query(collection(db, 'conversations'), where('memberIds', 'array-contains', uid), orderBy('lastActivityAt', 'desc'), limit(40))));
      expect(mine.docs.map((d) => d.id)).toEqual([cid]);
      const reads = await assertSucceeds(getDocs(query(collection(db, 'users', uid, 'readStates'), limit(500))));
      expect(reads.docs.map((d) => d.id)).toEqual([cid]);
      await assertSucceeds(getDocs(collection(db, 'conversations', cid, 'members')));
    }
    await assertSucceeds(sendFrom(as('alice'), 'alice', cid, 'first', 'Hi'));
    await assertSucceeds(sendFrom(as('bob'), 'bob', cid, 'reply', 'Hello'));
    const messages = await assertSucceeds(getDocs(query(collection(as('bob'), 'conversations', cid, 'messages'), orderBy('createdAt', 'desc'), limit(30))));
    expect(messages.size).toBe(2);
    expect((await adminDb().doc(`conversations/${cid}`).get()).data()!.messageCount).toBe(2);
  });

  it('keeps a third person out of it, and out of the others’ read positions', async () => {
    const { conversationId: cid } = await openDirectConversation('alice', 'bob');
    await assertFails(getDoc(doc(as('cara'), 'conversations', cid)));
    await assertFails(sendFrom(as('cara'), 'cara', cid, 'x', 'sneak'));
    await assertFails(getDocs(collection(as('cara'), 'users', 'alice', 'readStates')));
  });
});

describe('contact requests as the server writes them', () => {
  it('needs a request only when the other person limits new chats to contacts', async () => {
    await onlyContacts('bob');
    await expect(openDirectConversation('alice', 'bob')).rejects.toMatchObject({ status: 403, code: 'request_required' });
    // Saving someone as a contact is a private note: it never lets you into their chats.
    await adminDb().doc('users/alice/contacts/bob').set({ addedAt: new Date() });
    await expect(openDirectConversation('alice', 'bob')).rejects.toMatchObject({ code: 'request_required' });
  });

  it('shows a waiting request to both people and nobody else, then clears it when answered', async () => {
    await onlyContacts('bob');
    expect(await sendRequest('alice', 'bob', 'Hello Bob')).toEqual({ status: 'sent' });
    const mine = (uid: string) => getDocs(query(collection(as(uid), 'contactRequests'), where('participants', 'array-contains', uid), limit(100)));
    expect((await assertSucceeds(mine('bob'))).docs.map((d) => d.data().from)).toEqual(['alice']);
    expect((await assertSucceeds(mine('alice'))).docs.map((d) => d.data().to)).toEqual(['bob']);
    expect((await assertSucceeds(mine('cara'))).size).toBe(0);
    await assertFails(getDoc(doc(as('cara'), 'contactRequests', 'alice_bob')));
    await assertFails(updateDoc(doc(as('alice'), 'contactRequests', 'alice_bob'), { note: 'changed' }));

    const { conversationId } = await acceptRequest('bob', 'alice');
    expect(conversationId).toBe(directConversationId('alice', 'bob'));
    expect((await mine('bob')).size).toBe(0);
    expect((await mine('alice')).size).toBe(0);
    // Both are now each other's contacts, so the chat opens for both and the note is the first message.
    const contacts = (uid: string) => getDocs(collection(as(uid), 'users', uid, 'contacts'));
    expect((await assertSucceeds(contacts('alice'))).docs.map((d) => d.id)).toEqual(['bob']);
    expect((await assertSucceeds(contacts('bob'))).docs.map((d) => d.id)).toEqual(['alice']);
    const first = await assertSucceeds(getDocs(collection(as('alice'), 'conversations', conversationId, 'messages')));
    expect(first.docs.map((d) => d.data().text)).toEqual(['Hello Bob']);
    await assertSucceeds(sendFrom(as('bob'), 'bob', conversationId, 'answer', 'Hi Alice'));
  });

  it('tells the sender when the request is accepted, and only the sender', async () => {
    await onlyContacts('bob');
    await sendRequest('alice', 'bob', '');
    await acceptRequest('bob', 'alice');
    const notes = (uid: string) => getDocs(query(collection(as(uid), 'users', uid, 'notifications'), orderBy('createdAt', 'desc'), limit(30)));
    const alices = await assertSucceeds(notes('alice'));
    expect(alices.docs.map((d) => d.data().type)).toEqual(['request_accepted']);
    expect((await assertSucceeds(notes('bob'))).size).toBe(0);
    await assertFails(getDocs(collection(as('bob'), 'users', 'alice', 'notifications')));
    await assertSucceeds(updateDoc(alices.docs[0]!.ref, { read: true }));
  });

  it('lets a request be cancelled by the sender or declined by the receiver, and be asked again only after a wait', async () => {
    await onlyContacts('bob');
    await sendRequest('alice', 'bob', '');
    await cancelRequest('alice', 'bob');
    expect((await adminDb().collection('contactRequests').get()).size).toBe(0);
    await sendRequest('alice', 'bob', '');
    await declineRequest('bob', 'alice');
    expect((await adminDb().collection('contactRequests').get()).size).toBe(0);
    await expect(sendRequest('alice', 'bob', '')).rejects.toMatchObject({ code: 'request_cooldown' });
  });
});

describe('username search across old and new profiles', () => {
  /** The app's search query, as `searchProfiles` sends it. */
  const search = (uid: string, prefix: string) => getDocs(query(
    collection(as(uid), 'publicProfiles'), where('discoverable', '==', true),
    orderBy('username'), startAt(prefix), endAt(`${prefix}\uf8ff`), limit(10),
  ));
  /** A profile from before the search setting existed: no `discoverable` field. */
  const legacy = (uid: string, preferences?: Record<string, unknown>) => Promise.all([
    adminDb().doc(`publicProfiles/${uid}`).set({ username: uid, displayName: uid, bio: '', avatarUrl: null, avatarMediaId: null }),
    adminDb().doc(`users/${uid}`).set({ email: `${uid}@example.com`, ...(preferences ? { preferences } : {}) }),
  ]);
  const found = async (prefix: string) => (await assertSucceeds(search('alice', prefix))).docs.map((d) => d.id);

  it('finds an old profile once its missing field is filled in, and a new one straight away', async () => {
    await legacy('ana');
    await person('anabel');
    expect(await found('ana')).toEqual(['anabel']);
    await settleProfileDefaults('ana');
    expect(await found('ana')).toEqual(['ana', 'anabel']);
  });

  it('keeps old profiles out when their owner had limited who can reach them, or chose to hide', async () => {
    await legacy('quiet', { whoCanMessage: 'contacts' });
    await legacy('quinn');
    await adminDb().doc('publicProfiles/quinn').update({ discoverable: false });
    await Promise.all([settleProfileDefaults('quiet'), settleProfileDefaults('quinn')]);
    expect(await found('qu')).toEqual([]);
    // Opening a known profile still works; only search is affected.
    await assertSucceeds(getDoc(doc(as('alice'), 'publicProfiles', 'quiet')));
  });
});
