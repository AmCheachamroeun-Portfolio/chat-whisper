/**
 * Server services against the Firebase Emulator Suite. Run with `npm run test:rules`.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { adminDb } from '@/server/firebase-admin';
import { enforceRateLimit, RATE_LIMITS } from '@/server/rate-limit';
import { setBlocked } from '@/server/services/account';
import { openDirectConversation } from '@/server/services/conversations';
import { createGroup, groupAction } from '@/server/services/groups';
import { deleteMessage, forwardMessage } from '@/server/services/messages';
import { createProfile, isUsernameAvailable } from '@/server/services/profiles';
import { directConversationId } from '@/lib/constants';

const person = (uid: string, username = uid) => createProfile(uid, `${uid}@example.com`, { username, displayName: uid, bio: '' });
const conversation = async (cid: string) => (await adminDb().collection('conversations').doc(cid).get()).data()!;
const role = async (cid: string, uid: string) => (await adminDb().doc(`conversations/${cid}/members/${uid}`).get()).data()?.role;
const seedMessage = (cid: string, id: string, senderId: string) =>
  adminDb().doc(`conversations/${cid}/messages/${id}`).set({ senderId, type: 'text', text: 'hi', deletedAt: null, attachment: null });

beforeEach(async () => {
  await fetch(`http://${process.env.FIRESTORE_EMULATOR_HOST}/emulator/v1/projects/demo-chatwhisper/databases/(default)/documents`, { method: 'DELETE' });
  await Promise.all(['alice', 'bob', 'cara'].map((uid) => person(uid)));
});

describe('profiles', () => {
  it('keeps usernames unique and tolerates a retried registration', async () => {
    await expect(person('dan', 'alice')).rejects.toMatchObject({ status: 409 });
    await person('alice');
    expect(await isUsernameAvailable('dan', 'alice')).toBe(false);
  });

  it('keeps the email out of the public profile', async () => {
    const profile = (await adminDb().doc('publicProfiles/alice').get()).data()!;
    expect(profile.email).toBeUndefined();
  });
});

describe('direct conversations', () => {
  it('creates exactly one per pair', async () => {
    const [a, b] = await Promise.all([openDirectConversation('alice', 'bob'), openDirectConversation('bob', 'alice')]);
    expect(a.conversationId).toBe(b.conversationId);
    const all = await adminDb().collection('conversations').get();
    expect(all.size).toBe(1);
  });

  it('is refused and locked when someone is blocked', async () => {
    await setBlocked('bob', 'cara', true, directConversationId('bob', 'cara'));
    await expect(openDirectConversation('cara', 'bob')).rejects.toMatchObject({ status: 403 });
    const { conversationId } = await openDirectConversation('alice', 'bob');
    await setBlocked('alice', 'bob', true, conversationId);
    expect((await conversation(conversationId)).locked).toBe(true);
    await setBlocked('alice', 'bob', false, conversationId);
    expect((await conversation(conversationId)).locked).toBe(false);
  });
});

describe('groups', () => {
  const make = () => createGroup('alice', { name: 'Crew', description: '', memberIds: ['bob'] }).then((r) => r.conversationId);

  it('enforces roles on every action', async () => {
    const cid = await make();
    await expect(groupAction('bob', cid, { action: 'addMembers', memberIds: ['cara'] })).rejects.toMatchObject({ status: 403 });
    await expect(groupAction('bob', cid, { action: 'setRole', memberId: 'bob', role: 'admin' })).rejects.toMatchObject({ status: 403 });
    await expect(groupAction('cara', cid, { action: 'leave' })).rejects.toMatchObject({ status: 404 });
    await groupAction('alice', cid, { action: 'setRole', memberId: 'bob', role: 'admin' });
    await expect(groupAction('bob', cid, { action: 'removeMember', memberId: 'alice' })).rejects.toMatchObject({ status: 403 });
    await groupAction('bob', cid, { action: 'addMembers', memberIds: ['cara'] });
    expect((await conversation(cid)).memberIds).toEqual(['alice', 'bob', 'cara']);
  });

  it('requires an ownership transfer before the owner leaves', async () => {
    const cid = await make();
    await expect(groupAction('alice', cid, { action: 'leave' })).rejects.toMatchObject({ status: 409 });
    await groupAction('alice', cid, { action: 'transfer', memberId: 'bob' });
    await groupAction('alice', cid, { action: 'leave' });
    expect(await role(cid, 'bob')).toBe('owner');
    expect((await conversation(cid)).memberIds).toEqual(['bob']);
  });
});

describe('message actions', () => {
  it('lets only permitted people delete', async () => {
    const { conversationId: cid } = await openDirectConversation('alice', 'bob');
    await seedMessage(cid, 'm', 'alice');
    await expect(deleteMessage('bob', cid, 'm')).rejects.toMatchObject({ status: 403 });
    await expect(deleteMessage('cara', cid, 'm')).rejects.toMatchObject({ status: 403 });
    await deleteMessage('alice', cid, 'm');
    expect((await adminDb().doc(`conversations/${cid}/messages/m`).get()).data()).toMatchObject({ text: '' });
  });

  it('forwards once, and only between the caller’s conversations', async () => {
    const from = (await openDirectConversation('alice', 'bob')).conversationId;
    const to = (await openDirectConversation('alice', 'cara')).conversationId;
    await seedMessage(from, 'm', 'bob');
    const request = { sourceConversationId: from, messageId: 'm', targets: [{ conversationId: to, messageId: 'copy' }] };
    await expect(forwardMessage('cara', request)).rejects.toMatchObject({ status: 403 });
    await forwardMessage('alice', request);
    await forwardMessage('alice', request);
    expect((await conversation(to)).messageCount).toBe(1);
  });
});

describe('rate limiting', () => {
  it('holds a persistent per-user limit', async () => {
    const [allowed] = RATE_LIMITS.account;
    for (let i = 0; i < allowed; i += 1) await enforceRateLimit('alice', 'account');
    await expect(enforceRateLimit('alice', 'account')).rejects.toMatchObject({ status: 429 });
    await enforceRateLimit('bob', 'account');
  });
});
