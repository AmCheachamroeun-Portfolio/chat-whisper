/**
 * Security rules against the Firebase Emulator Suite. Run with `npm run test:rules`.
 */
import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import {
  collection, collectionGroup, deleteDoc, deleteField, doc, getDoc, getDocs, increment, limit, orderBy, query,
  serverTimestamp, setDoc, Timestamp, updateDoc, where, writeBatch, type Firestore,
} from 'firebase/firestore';
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

let env: RulesTestEnvironment;
const CID = 'c1';
const as = (uid: string, verified = true) =>
  env.authenticatedContext(uid, { email_verified: verified }).firestore() as unknown as Firestore;

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-chatwhisper',
    firestore: { rules: readFileSync('firestore.rules', 'utf8'), host: '127.0.0.1', port: 8080 },
    database: { rules: readFileSync('database.rules.json', 'utf8'), host: '127.0.0.1', port: 9000 },
  });
});
afterAll(() => env?.cleanup());

const zero = Timestamp.fromMillis(0);

beforeEach(async () => {
  await env.clearFirestore();
  await env.clearDatabase();
  await env.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore() as unknown as Firestore;
    for (const uid of ['alice', 'bob', 'mallory', 'hidden']) {
      await setDoc(doc(db, 'publicProfiles', uid), { username: uid, displayName: uid, discoverable: uid !== 'hidden' });
      await setDoc(doc(db, 'users', uid), { email: `${uid}@example.com`, preferences: {} });
    }
    await setDoc(doc(db, 'conversations', CID), {
      type: 'group', memberIds: ['alice', 'bob'], locked: false, name: 'Test', createdBy: 'alice',
      messageCount: 1, lastActivityAt: Timestamp.now(),
      lastMessage: { id: 'seed', senderId: 'bob', type: 'text', text: 'hello' },
    });
    for (const [uid, role] of [['alice', 'owner'], ['bob', 'member']] as const) {
      await setDoc(doc(db, 'conversations', CID, 'members', uid), { uid, role, joinedAt: zero, lastSentAt: zero });
    }
    await setDoc(doc(db, 'conversations', CID, 'messages', 'seed'), message('bob', { createdAt: Timestamp.now() }));
  });
});

function message(senderId: string, extra: Record<string, unknown> = {}) {
  return {
    senderId, type: 'text', text: 'hello', createdAt: serverTimestamp(), editedAt: null, deletedAt: null,
    replyTo: null, forwarded: false, attachment: null, reactions: {}, ...extra,
  };
}

/** Mirrors the client's three-write send. */
function send(db: Firestore, uid: string, id: string, extra: Record<string, unknown> = {}) {
  const batch = writeBatch(db);
  const data = message(uid, extra);
  batch.set(doc(db, 'conversations', CID, 'messages', id), data);
  batch.update(doc(db, 'conversations', CID), {
    lastMessage: { id, senderId: data.senderId, type: data.type, text: 'hello' },
    lastActivityAt: serverTimestamp(), messageCount: increment(1),
  });
  batch.update(doc(db, 'conversations', CID, 'members', uid), { lastSentAt: serverTimestamp() });
  return batch.commit();
}

const messageRef = (db: Firestore, id = 'seed') => doc(db, 'conversations', CID, 'messages', id);

describe('quoting messages', () => {
  const reply = (preview: string) => ({ replyTo: { id: 'seed', senderId: 'bob', type: 'text', preview } });

  it('will not copy words out of a deleted message', async () => {
    await env.withSecurityRulesDisabled((c) =>
      updateDoc(messageRef(c.firestore() as unknown as Firestore), { text: '', deletedAt: Timestamp.now() }));
    await assertFails(send(as('alice'), 'alice', 'm1', reply('hello')));
    await assertSucceeds(send(as('alice'), 'alice', 'm2', reply('Message deleted')));
  });
});

describe('conversation access', () => {
  it('lets members read and keeps everyone else out', async () => {
    await assertSucceeds(getDoc(doc(as('alice'), 'conversations', CID)));
    await assertSucceeds(getDoc(messageRef(as('alice'))));
    for (const db of [as('mallory'), as('alice', false), env.unauthenticatedContext().firestore() as unknown as Firestore]) {
      await assertFails(getDoc(doc(db, 'conversations', CID)));
      await assertFails(getDoc(messageRef(db)));
      await assertFails(getDocs(collection(db, 'conversations', CID, 'members')));
    }
  });

  it('allows only a membership-filtered list', async () => {
    const db = as('alice');
    await assertSucceeds(getDocs(query(collection(db, 'conversations'), where('memberIds', 'array-contains', 'alice'), orderBy('lastActivityAt', 'desc'), limit(40))));
    await assertFails(getDocs(collection(db, 'conversations')));
  });

  it('no longer lets anyone sweep every membership record', async () => {
    const db = as('alice');
    await assertFails(getDocs(query(collectionGroup(db, 'members'), where('uid', '==', 'alice'))));
  });

  it('does not let a member write pins or any other conversation detail', async () => {
    const db = as('alice');
    await assertFails(updateDoc(doc(db, 'conversations', CID), { pins: [{ messageId: 'seed', pinnedBy: 'alice', pinnedAt: Timestamp.now() }] }));
    await assertFails(setDoc(doc(db, 'conversations', 's_alice'), { type: 'saved', memberIds: ['alice'], pins: [] }));
  });

  it('blocks client changes to membership and group details', async () => {
    const db = as('bob');
    await assertFails(updateDoc(doc(db, 'conversations', CID), { memberIds: ['alice', 'bob', 'mallory'] }));
    await assertFails(updateDoc(doc(db, 'conversations', CID), { name: 'Mine now' }));
    await assertFails(setDoc(doc(db, 'conversations', 'new'), { memberIds: ['bob'] }));
  });
});

describe('sending messages', () => {
  it('accepts a complete batch from a member', async () => {
    await assertSucceeds(send(as('alice'), 'alice', 'm1'));
  });

  it('rejects outsiders and impersonation', async () => {
    await assertFails(send(as('mallory'), 'mallory', 'm1'));
    await assertFails(send(as('alice'), 'alice', 'm1', { senderId: 'bob' }));
  });

  it('rejects a message without its summary and rate-limit writes', async () => {
    await assertFails(setDoc(messageRef(as('alice'), 'm1'), message('alice')));
  });

  it.each([
    ['a forged system message', { type: 'system' }],
    ['a client timestamp', { createdAt: Timestamp.fromMillis(1) }],
    ['unknown fields', { pinned: true }],
    ['empty text', { text: '' }],
    ['oversized text', { text: 'x'.repeat(4001) }],
    ['a pre-filled reaction', { reactions: { bob: '👍' } }],
    ['a forged forward flag', { forwarded: true }],
  ])('rejects %s', async (_label, extra) => {
    await assertFails(send(as('alice'), 'alice', 'm1', extra));
  });

  it('rejects bursts and duplicate IDs', async () => {
    const db = as('alice');
    await assertSucceeds(send(db, 'alice', 'm1'));
    await assertFails(send(db, 'alice', 'm2'));
    await new Promise((resolve) => setTimeout(resolve, 400));
    await assertFails(send(db, 'alice', 'm1'));
  });

  it('rejects sending to a locked conversation', async () => {
    await env.withSecurityRulesDisabled((c) => updateDoc(doc(c.firestore() as unknown as Firestore, 'conversations', CID), { locked: true }));
    await assertFails(send(as('alice'), 'alice', 'm1'));
  });

  it('accepts only the sender’s own completed upload for this conversation', async () => {
    const media = { ownerId: 'alice', conversationId: CID, status: 'ready', kind: 'file', name: 'a.pdf', mime: 'application/pdf', bytes: 10 };
    await env.withSecurityRulesDisabled(async (c) => {
      const db = c.firestore() as unknown as Firestore;
      await setDoc(doc(db, 'media', 'mine'), media);
      await setDoc(doc(db, 'media', 'theirs'), { ...media, ownerId: 'bob' });
      await setDoc(doc(db, 'media', 'elsewhere'), { ...media, conversationId: 'c2' });
    });
    const attach = (mediaId: string) => ({ type: 'file', attachment: { mediaId, name: 'a.pdf', mime: 'application/pdf', size: 10, width: null, height: null, duration: null } });
    await assertFails(send(as('alice'), 'alice', 'm1', attach('theirs')));
    await assertFails(send(as('alice'), 'alice', 'm1', attach('elsewhere')));
    await assertSucceeds(send(as('alice'), 'alice', 'm1', attach('mine')));
  });
});

describe('changing messages', () => {
  it('lets only the sender edit, and nobody delete directly', async () => {
    const edit = { text: 'edited', editedAt: serverTimestamp() };
    await assertFails(updateDoc(messageRef(as('alice')), edit));
    await assertSucceeds(updateDoc(messageRef(as('bob')), edit));
    await assertFails(updateDoc(messageRef(as('bob')), { senderId: 'alice' }));
    await assertFails(deleteDoc(messageRef(as('bob'))));
  });

  it('limits reactions to the caller’s own entry', async () => {
    await assertSucceeds(updateDoc(messageRef(as('alice')), { 'reactions.alice': '👍' }));
    await assertFails(updateDoc(messageRef(as('alice')), { 'reactions.bob': '👎' }));
    await assertFails(updateDoc(messageRef(as('mallory')), { 'reactions.mallory': '👍' }));
  });
});

describe('membership records', () => {
  const memberRef = (uid: string, target = uid) => doc(as(uid), 'conversations', CID, 'members', target);

  it('lets a member change nothing but their own send time', async () => {
    await assertSucceeds(updateDoc(memberRef('bob'), { lastSentAt: serverTimestamp() }));
    await assertFails(updateDoc(memberRef('bob', 'alice'), { lastSentAt: serverTimestamp() }));
    await assertFails(updateDoc(memberRef('bob'), { readCount: 1 }));
    await assertFails(updateDoc(memberRef('bob'), { lastReadAt: serverTimestamp() }));
  });

  it('lets a member clear read positions left in the old place, and no one else’s', async () => {
    await env.withSecurityRulesDisabled((c) => updateDoc(doc(c.firestore() as unknown as Firestore, 'conversations', CID, 'members', 'bob'), { readCount: 1, lastReadAt: zero }));
    await assertSucceeds(updateDoc(memberRef('bob'), { readCount: deleteField(), lastReadAt: deleteField() }));
    await assertFails(updateDoc(memberRef('bob', 'alice'), { readCount: deleteField() }));
  });

  it('prevents self-promotion', async () => {
    await assertFails(updateDoc(memberRef('bob'), { role: 'admin' }));
    await assertFails(setDoc(memberRef('mallory'), { uid: 'mallory', role: 'owner' }));
  });
});

describe('read positions', () => {
  const state = (uid: string, cid = CID) => doc(as(uid), 'users', uid, 'readStates', cid);

  it('are private to their owner', async () => {
    await assertSucceeds(setDoc(state('bob'), { readCount: 1, lastReadAt: serverTimestamp() }));
    await assertSucceeds(getDoc(state('bob')));
    await assertFails(getDoc(doc(as('alice'), 'users', 'bob', 'readStates', CID)));
    await assertFails(getDocs(collection(as('alice'), 'users', 'bob', 'readStates')));
    await assertSucceeds(getDocs(collection(as('bob'), 'users', 'bob', 'readStates')));
  });

  it('cannot run ahead of the conversation, go negative, or carry extra fields', async () => {
    await assertFails(setDoc(state('bob'), { readCount: 99, lastReadAt: serverTimestamp() }));
    await assertFails(setDoc(state('bob'), { readCount: -1, lastReadAt: serverTimestamp() }));
    await assertFails(setDoc(state('bob'), { readCount: 1, lastReadAt: serverTimestamp(), extra: true }));
    await assertFails(setDoc(state('bob'), { readCount: 1, lastReadAt: Timestamp.fromMillis(5) }));
  });

  it('can only be written for conversations the person belongs to', async () => {
    await assertFails(setDoc(state('mallory'), { readCount: 0, lastReadAt: serverTimestamp() }));
    await assertFails(setDoc(doc(as('mallory'), 'users', 'bob', 'readStates', CID), { readCount: 0, lastReadAt: serverTimestamp() }));
  });
});

describe('read receipts', () => {
  const receipt = (uid: string, owner = uid) => doc(as(uid), 'conversations', CID, 'receipts', owner);

  it('are shared inside the conversation and nowhere else', async () => {
    await assertSucceeds(setDoc(receipt('bob'), { lastReadAt: serverTimestamp() }));
    await assertSucceeds(getDoc(receipt('alice', 'bob')));
    await assertFails(getDoc(receipt('mallory', 'bob')));
  });

  it('can only be written by the member they describe', async () => {
    await assertFails(setDoc(receipt('alice', 'bob'), { lastReadAt: serverTimestamp() }));
    await assertFails(setDoc(receipt('mallory'), { lastReadAt: serverTimestamp() }));
    await assertFails(setDoc(receipt('bob'), { lastReadAt: serverTimestamp(), note: 'x' }));
    await assertFails(setDoc(receipt('bob'), { lastReadAt: Timestamp.fromMillis(5) }));
  });

  it('stop being written the moment someone turns read receipts off', async () => {
    await assertSucceeds(updateDoc(doc(as('bob'), 'users', 'bob'), { 'preferences.readReceipts': false }));
    await assertFails(setDoc(receipt('bob'), { lastReadAt: serverTimestamp() }));
    await assertSucceeds(updateDoc(doc(as('bob'), 'users', 'bob'), { 'preferences.readReceipts': true }));
    await assertSucceeds(setDoc(receipt('bob'), { lastReadAt: serverTimestamp() }));
  });

  it('can be removed by their owner only', async () => {
    await assertSucceeds(setDoc(receipt('bob'), { lastReadAt: serverTimestamp() }));
    await assertFails(deleteDoc(receipt('alice', 'bob')));
    await assertSucceeds(deleteDoc(receipt('bob')));
  });
});

describe('private data', () => {
  it('keeps account documents private and limits what can change', async () => {
    await assertSucceeds(getDoc(doc(as('alice'), 'users', 'alice')));
    await assertFails(getDoc(doc(as('bob'), 'users', 'alice')));
    await assertSucceeds(updateDoc(doc(as('alice'), 'users', 'alice'), { 'preferences.showOnline': false }));
    await assertFails(updateDoc(doc(as('alice'), 'users', 'alice'), { email: 'other@example.com' }));
    await assertFails(updateDoc(doc(as('alice'), 'users', 'alice'), { 'preferences.role': 'admin' }));
  });

  it('exposes profiles without allowing writes or bulk download', async () => {
    const db = as('alice');
    await assertSucceeds(getDocs(query(collection(db, 'publicProfiles'), where('discoverable', '==', true), orderBy('username'), limit(20))));
    await assertFails(getDocs(collection(db, 'publicProfiles')));
    await assertFails(getDocs(query(collection(db, 'publicProfiles'), orderBy('username'), limit(20))));
    await assertFails(getDocs(query(collection(db, 'publicProfiles'), where('discoverable', '==', false), orderBy('username'), limit(20))));
    await assertFails(updateDoc(doc(db, 'publicProfiles', 'alice'), { displayName: 'x' }));
  });

  it('keeps people who opted out of search out of results, but still opens them by ID', async () => {
    const db = as('alice');
    const found = await getDocs(query(collection(db, 'publicProfiles'), where('discoverable', '==', true), orderBy('username'), limit(20)));
    expect(found.docs.map((d) => d.id)).not.toContain('hidden');
    await assertSucceeds(getDoc(doc(db, 'publicProfiles', 'hidden')));
  });

  it('closes server-only collections', async () => {
    for (const path of ['usernames/alice', 'media/x', 'rateLimits/alice_profile']) {
      await assertFails(getDoc(doc(as('alice'), path)));
      await assertFails(setDoc(doc(as('alice'), path), { a: 1 }));
    }
    await assertFails(setDoc(doc(as('alice'), 'users/alice/blockedUsers/bob'), { createdAt: serverTimestamp() }));
    await assertFails(setDoc(doc(as('alice'), 'users/alice/notifications/n'), { read: false }));
  });

  it('validates contacts', async () => {
    const add = (id: string) => setDoc(doc(as('alice'), 'users/alice/contacts', id), { addedAt: serverTimestamp() });
    await assertSucceeds(add('bob'));
    await assertFails(add('alice'));
    await assertFails(add('nobody'));
    await env.withSecurityRulesDisabled((c) => setDoc(doc(c.firestore() as unknown as Firestore, 'users/alice/blockedUsers/mallory'), {}));
    await assertFails(add('mallory'));
  });
});

describe('Realtime Database', () => {
  const rtdb = (uid: string) => env.authenticatedContext(uid, { email_verified: true }).database();
  const admin = (values: Record<string, unknown>) => env.withSecurityRulesDisabled(async (c) => { await c.database().ref().update(values); });

  it('shows presence only to people sharing a conversation', async () => {
    await admin({ 'status/alice/connections/x': true, 'access/alice/bob/c1': true });
    await assertSucceeds(rtdb('bob').ref('status/alice/connections').once('value'));
    await assertFails(rtdb('mallory').ref('status/alice/connections').once('value'));
  });

  it('hides presence when blocked or switched off', async () => {
    await admin({ 'access/alice/bob/c1': true, 'blocks/alice/bob': true });
    await assertFails(rtdb('bob').ref('status/alice/connections').once('value'));
    await admin({ 'blocks/alice/bob': null, 'prefs/alice/showOnline': false });
    await assertFails(rtdb('bob').ref('status/alice/connections').once('value'));
    await assertSucceeds(rtdb('alice').ref('status/alice/connections').once('value'));
  });

  it('limits typing state to members writing their own', async () => {
    await admin({ 'members/c1/alice': true });
    await assertSucceeds(rtdb('alice').ref('typing/c1/alice').set(Date.now()));
    await assertFails(rtdb('alice').ref('typing/c1/bob').set(Date.now()));
    await assertFails(rtdb('mallory').ref('typing/c1/mallory').set(Date.now()));
    await assertFails(rtdb('mallory').ref('typing/c1').once('value'));
  });

  it('refuses client writes to the access mirror and other people’s status', async () => {
    for (const path of ['members/c1/mallory', 'access/alice/mallory/c1', 'blocks/alice/mallory', 'status/alice/connections/y', 'prefs/alice/showOnline']) {
      await assertFails(rtdb('mallory').ref(path).set(true));
    }
  });
});
