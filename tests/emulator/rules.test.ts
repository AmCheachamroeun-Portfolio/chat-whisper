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
import { storedPreview } from '@/features/chat/model';
import type { MessageType } from '@/types/models';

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

const bypass = (work: (db: Firestore) => Promise<unknown>) =>
  env.withSecurityRulesDisabled(async (c) => { await work(c.firestore() as unknown as Firestore); });

/** Lets the same person send again at once, so rate limiting does not decide the result. */
const rest = (uid: string) => bypass((db) => updateDoc(doc(db, 'conversations', CID, 'members', uid), { lastSentAt: zero }));

const upload = (kind: string, extra: Record<string, unknown> = {}) => ({
  ownerId: 'alice', conversationId: CID, status: 'ready', kind, name: 'a.bin', mime: 'application/octet-stream', bytes: 10, ...extra,
});
const attachmentFor = (mediaId: string) => ({
  mediaId, name: 'a.bin', mime: 'application/octet-stream', size: 10, width: null, height: null, duration: null,
});

/** A send with a conversation summary chosen by the caller. */
async function sendSummarised(id: string, extra: Record<string, unknown>, summary: Record<string, unknown>) {
  await rest('alice');
  const db = as('alice');
  const batch = writeBatch(db);
  batch.set(messageRef(db, id), message('alice', extra));
  batch.update(doc(db, 'conversations', CID), { lastMessage: summary, lastActivityAt: serverTimestamp(), messageCount: increment(1) });
  batch.update(doc(db, 'conversations', CID, 'members', 'alice'), { lastSentAt: serverTimestamp() });
  return batch.commit();
}
const summary = (id: string, type: MessageType, text: string) => ({ id, senderId: 'alice', type, text });

describe('conversation summaries', () => {
  // The app builds the summary with storedPreview, so these also prove the app and the rules agree.
  it.each([
    ['a short message', 'See you at 6'],
    ['a long message', 'a'.repeat(500)],
    ['several lines', `first line\nsecond line\n${'more '.repeat(60)}`],
    ['a long run of emoji', '😀'.repeat(200)],
    ['emoji that straddle the cut', `a${'😀'.repeat(200)}`],
  ])('accepts the app’s own summary of %s', async (_label, text) => {
    await assertSucceeds(sendSummarised('m1', { text }, summary('m1', 'text', storedPreview('text', text))));
  });

  it.each(['image', 'video', 'voice', 'file'] as const)('accepts the app’s own summary of an uncaptioned %s', async (type) => {
    await bypass((db) => setDoc(doc(db, 'media', 'f'), upload(type)));
    await assertSucceeds(sendSummarised('m1', { type, text: '', attachment: attachmentFor('f') },
      summary('m1', type, storedPreview(type, '', 'a.bin'))));
  });

  it('refuses words the message does not start with, or a cut short enough to change the meaning', async () => {
    const text = `I will not be there tonight. ${'x'.repeat(300)}`;
    for (const copy of ['Something else entirely', 'I will', text.slice(0, 141)]) {
      await assertFails(sendSummarised('m1', { text }, summary('m1', 'text', copy)));
    }
    await assertFails(sendSummarised('m1', { text: 'hello' }, summary('m1', 'text', 'Photo')));
  });

  it('refuses a wrong sender, type or extra field', async () => {
    const honest = summary('m1', 'text', 'hello');
    await assertFails(sendSummarised('m1', {}, { ...honest, senderId: 'bob' }));
    await assertFails(sendSummarised('m1', {}, { ...honest, type: 'image' }));
    await assertFails(sendSummarised('m1', {}, { ...honest, note: 'x' }));
    await assertSucceeds(sendSummarised('m1', {}, honest));
  });

  it('follows an edit by the sender only, with the new words', async () => {
    const edit = (uid: string, copy: string) => {
      const db = as(uid);
      const batch = writeBatch(db);
      batch.update(messageRef(db), { text: 'edited words', editedAt: serverTimestamp() });
      batch.update(doc(db, 'conversations', CID), { lastMessage: { id: 'seed', senderId: 'bob', type: 'text', text: copy } });
      return batch.commit();
    };
    await assertFails(edit('alice', 'edited words'));
    await assertFails(edit('bob', 'different words'));
    await assertSucceeds(edit('bob', 'edited words'));
  });
});

describe('quoting messages', () => {
  const reply = (preview: string) => ({ replyTo: { id: 'seed', senderId: 'bob', type: 'text', preview } });

  it('will not copy words out of a deleted message', async () => {
    await env.withSecurityRulesDisabled((c) =>
      updateDoc(messageRef(c.firestore() as unknown as Firestore), { text: '', deletedAt: Timestamp.now() }));
    await assertFails(send(as('alice'), 'alice', 'm1', reply('hello')));
    await assertSucceeds(send(as('alice'), 'alice', 'm2', reply('Message deleted')));
  });

  it('refuses altered words, a wrong author or a wrong type', async () => {
    const quote = { id: 'seed', senderId: 'bob', type: 'text', preview: 'hello' };
    for (const change of [{ preview: 'goodbye' }, { senderId: 'alice' }, { type: 'image' }]) {
      await assertFails(send(as('alice'), 'alice', 'm1', { replyTo: { ...quote, ...change } }));
    }
    await assertSucceeds(send(as('alice'), 'alice', 'm1', { replyTo: quote }));
  });

  it('cannot quote a message from another conversation', async () => {
    await bypass((db) => setDoc(doc(db, 'conversations', 'c2', 'messages', 'elsewhere'), message('bob', { createdAt: Timestamp.now() })));
    await assertFails(send(as('alice'), 'alice', 'm1', { replyTo: { id: 'elsewhere', senderId: 'bob', type: 'text', preview: 'hello' } }));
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

  it('refuses a file that is unfinished or being removed', async () => {
    await bypass(async (db) => {
      await setDoc(doc(db, 'media', 'waiting'), upload('file', { status: 'pending' }));
      await setDoc(doc(db, 'media', 'going'), upload('file', { status: 'retiring' }));
    });
    for (const mediaId of ['waiting', 'going', 'missing']) {
      await assertFails(send(as('alice'), 'alice', 'm1', { type: 'file', attachment: attachmentFor(mediaId) }));
    }
  });
});

describe('the first message in a new conversation', () => {
  // Shaped as the server creates a direct conversation: members hold no read position, and each
  // person gets a private read-position record. Older rules demanded `readCount` on the member
  // record, which refused this very batch; the same message sat unsent behind a spinner.
  const DIRECT = 'd_alice_bob';

  beforeEach(async () => {
    await bypass(async (db) => {
      await setDoc(doc(db, 'conversations', DIRECT), {
        type: 'direct', memberIds: ['alice', 'bob'], participants: ['alice', 'bob'], createdBy: 'alice', name: '',
        description: '', avatarUrl: null, avatarMediaId: null, locked: false, pins: [], messageCount: 0,
        lastMessage: null, lastActivityAt: Timestamp.now(), createdAt: Timestamp.now(),
      });
      for (const uid of ['alice', 'bob']) {
        await setDoc(doc(db, 'conversations', DIRECT, 'members', uid), { uid, role: 'member', joinedAt: zero, lastSentAt: zero });
        await setDoc(doc(db, 'users', uid, 'readStates', DIRECT), { readCount: 0, lastReadAt: zero });
      }
    });
  });

  /** Mirrors `commitMessage` in src/features/chat/repository.ts, including its read-position write. */
  const sendFirst = (db: Firestore, caughtUp: boolean | undefined) => {
    const batch = writeBatch(db);
    batch.set(doc(db, 'conversations', DIRECT, 'messages', 'first'), message('alice', { text: 'Hi' }));
    batch.update(doc(db, 'conversations', DIRECT), {
      lastMessage: { id: 'first', senderId: 'alice', type: 'text', text: 'Hi' },
      lastActivityAt: serverTimestamp(), messageCount: increment(1),
    });
    batch.update(doc(db, 'conversations', DIRECT, 'members', 'alice'), { lastSentAt: serverTimestamp() });
    if (caughtUp !== undefined) {
      batch.set(
        doc(db, 'users', 'alice', 'readStates', DIRECT),
        { lastReadAt: serverTimestamp(), ...(caughtUp ? { readCount: increment(1) } : {}) },
        { merge: true },
      );
    }
    return batch.commit();
  };

  it('is accepted, and moves the sender’s read position with it', async () => {
    await assertSucceeds(sendFirst(as('alice'), true));
  });

  it('is accepted when the read position has not loaded yet', async () => {
    await assertSucceeds(sendFirst(as('alice'), undefined));
  });

  it('is accepted when the sender had unread messages, leaving the position where it was', async () => {
    await assertSucceeds(sendFirst(as('alice'), false));
  });

  it('lets the sender load the read positions and the conversation list the chat waits for', async () => {
    await assertSucceeds(getDocs(query(collection(as('alice'), 'users', 'alice', 'readStates'), limit(500))));
    await assertSucceeds(getDocs(query(collection(as('alice'), 'conversations'), where('memberIds', 'array-contains', 'alice'))));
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

  it('hides other people’s marks from someone who does not share their own', async () => {
    const list = (uid: string) => getDocs(collection(as(uid), 'conversations', CID, 'receipts'));
    await assertSucceeds(setDoc(receipt('alice'), { lastReadAt: serverTimestamp() }));
    await assertSucceeds(setDoc(receipt('bob'), { lastReadAt: serverTimestamp() }));
    await assertSucceeds(updateDoc(doc(as('bob'), 'users', 'bob'), { 'preferences.readReceipts': false }));
    await assertFails(getDoc(receipt('bob', 'alice')));
    await assertFails(list('bob'));
    await assertSucceeds(getDoc(receipt('bob')));
    await assertSucceeds(updateDoc(doc(as('bob'), 'users', 'bob'), { 'preferences.readReceipts': true }));
    await assertSucceeds(getDoc(receipt('bob', 'alice')));
    await assertSucceeds(list('bob'));
  });

  it('can be removed by their owner only', async () => {
    await assertSucceeds(setDoc(receipt('bob'), { lastReadAt: serverTimestamp() }));
    await assertFails(deleteDoc(receipt('alice', 'bob')));
    await assertSucceeds(deleteDoc(receipt('bob')));
  });
});

describe('preferences', () => {
  const save = (key: string, value: unknown) => updateDoc(doc(as('alice'), 'users', 'alice'), { [`preferences.${key}`]: value });

  it.each([
    'showOnline', 'showLastSeen', 'readReceipts', 'showTyping', 'allowRequests', 'inAppAlerts',
    'browserNotifications', 'messagePreviews', 'autoLoadImages', 'enterToSend',
  ])('accepts only true or false for %s', async (key) => {
    await assertSucceeds(save(key, false));
    await assertSucceeds(save(key, true));
    await assertFails(save(key, 'yes'));
  });

  it('accepts only the two choices for who can message', async () => {
    await assertSucceeds(save('whoCanMessage', 'contacts'));
    await assertSucceeds(save('whoCanMessage', 'everyone'));
    await assertFails(save('whoCanMessage', 'nobody'));
  });

  it('still saves for an account created before the newer keys existed', async () => {
    await bypass((db) => setDoc(doc(db, 'users', 'alice'), { email: 'alice@example.com', preferences: { showOnline: true } }));
    await assertSucceeds(save('showLastSeen', false));
  });
});

describe('contact requests, waiting periods and reports', () => {
  beforeEach(() => bypass(async (db) => {
    await setDoc(doc(db, 'contactRequests', 'alice_bob'), { from: 'alice', to: 'bob', participants: ['alice', 'bob'], note: '' });
    await setDoc(doc(db, 'requestCooldowns', 'alice_bob'), { participants: ['alice', 'bob'] });
    await setDoc(doc(db, 'reports', 'r1'), { reporterId: 'alice' });
  }));
  const named = (uid: string, about = uid) =>
    getDocs(query(collection(as(uid), 'contactRequests'), where('participants', 'array-contains', about), limit(50)));

  it('shows a request to the two people named and nobody else', async () => {
    for (const uid of ['alice', 'bob']) {
      await assertSucceeds(getDoc(doc(as(uid), 'contactRequests', 'alice_bob')));
      await assertSucceeds(named(uid));
    }
    await assertFails(getDoc(doc(as('mallory'), 'contactRequests', 'alice_bob')));
    await assertFails(named('mallory', 'alice'));
    await assertFails(getDocs(collection(as('alice'), 'contactRequests')));
  });

  it('lets no browser write a request, even one of the people in it', async () => {
    const ref = doc(as('alice'), 'contactRequests', 'alice_bob');
    await assertFails(updateDoc(ref, { note: 'changed' }));
    await assertFails(deleteDoc(ref));
    await assertFails(setDoc(doc(as('alice'), 'contactRequests', 'alice_mallory'), { participants: ['alice', 'mallory'] }));
  });

  it('keeps waiting periods and reports closed, including to the people involved', async () => {
    for (const path of ['requestCooldowns/alice_bob', 'reports/r1']) {
      await assertFails(getDoc(doc(as('alice'), path)));
      await assertFails(setDoc(doc(as('alice'), path), { a: 1 }));
      await assertFails(deleteDoc(doc(as('alice'), path)));
    }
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
    for (const path of [
      'usernames/alice', 'media/x', 'rateLimits/alice_profile', 'mirrorRepairs/c1',
      'pushDevices/alice', 'pushTokens/h', 'pushSent/k',
    ]) {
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

  it('stops typing writes when typing is hidden, but still lets the indicator be removed', async () => {
    await admin({ 'members/c1/alice': true, 'typing/c1/alice': 1, 'prefs/alice/showTyping': false });
    await assertFails(rtdb('alice').ref('typing/c1/alice').set(Date.now()));
    await assertSucceeds(rtdb('alice').ref('typing/c1/alice').remove());
    await assertSucceeds(rtdb('alice').ref('prefs/alice/showTyping').set(true));
    await assertSucceeds(rtdb('alice').ref('typing/c1/alice').set(Date.now()));
  });

  it('ends typing and presence access once the mirror entry is gone', async () => {
    await admin({ 'members/c1/cara': true, 'access/alice/cara/c1': true, 'status/alice/connections/x': true });
    await assertSucceeds(rtdb('cara').ref('typing/c1').once('value'));
    await assertSucceeds(rtdb('cara').ref('status/alice/connections').once('value'));
    await admin({ 'members/c1/cara': null, 'access/alice/cara/c1': null });
    await assertFails(rtdb('cara').ref('typing/c1').once('value'));
    await assertFails(rtdb('cara').ref('typing/c1/cara').set(Date.now()));
    await assertFails(rtdb('cara').ref('status/alice/connections').once('value'));
  });

  it('refuses client writes to the access mirror and other people’s status', async () => {
    for (const path of ['members/c1/mallory', 'access/alice/mallory/c1', 'blocks/alice/mallory', 'status/alice/connections/y', 'prefs/alice/showOnline']) {
      await assertFails(rtdb('mallory').ref(path).set(true));
    }
  });
});
