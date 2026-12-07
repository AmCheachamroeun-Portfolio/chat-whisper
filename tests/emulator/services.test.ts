/**
 * Server services against the Firebase Emulator Suite. Run with `npm run test:rules`.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { adminDb, adminRtdb } from '@/server/firebase-admin';
import { drainMirrorRepairs } from '@/server/mirror';
import { enforceRateLimit, RATE_LIMITS } from '@/server/rate-limit';
import { setBlocked } from '@/server/services/account';
import { openDirectConversation, repairMirror } from '@/server/services/conversations';
import { createGroup, groupAction } from '@/server/services/groups';
import { createInvite, joinByInvite, listInvites } from '@/server/services/invites';
import { completeUpload } from '@/server/services/media';
import { deleteMessage, forwardMessage } from '@/server/services/messages';
import { createProfile, isUsernameAvailable } from '@/server/services/profiles';
import { directConversationId, LIMITS } from '@/lib/constants';

/** No file service is contacted: only the calls made to it are checked. */
const cloud = vi.hoisted(() => ({
  uploader: { destroy: vi.fn(async () => ({ result: 'ok' })) },
  api: { resource: vi.fn(async (): Promise<Record<string, unknown>> => ({ bytes: 10, format: 'png' })) },
}));
vi.mock('@/server/cloudinary', () => ({ cloudinaryClient: () => ({ sdk: cloud, env: {} }) }));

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

describe('invite links under pressure', () => {
  const crew = () => createGroup('alice', { name: 'Crew', description: '', memberIds: ['bob'] }).then((r) => r.conversationId);

  it('lets only one of two people use a single-use link at the same moment', async () => {
    await Promise.all(['dina', 'evan'].map((uid) => person(uid)));
    const cid = await crew();
    const { code } = await createInvite('alice', cid, { days: 1, maxUses: 1 });
    const results = await Promise.allSettled([joinByInvite('dina', code), joinByInvite('evan', code)]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect((await conversation(cid)).memberIds).toHaveLength(3);
  });

  it('holds the limit of live links when several are made at once', async () => {
    const cid = await crew();
    const make = () => createInvite('alice', cid, { days: 1, maxUses: null });
    for (let i = 0; i < LIMITS.activeInvites - 1; i += 1) await make();
    const results = await Promise.allSettled([make(), make(), make()]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect((await listInvites('alice', cid)).invites).toHaveLength(LIMITS.activeInvites);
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

describe('follow-up clean-up', () => {
  it('removes quoted words when the original is deleted', async () => {
    const { conversationId: cid } = await openDirectConversation('alice', 'bob');
    await seedMessage(cid, 'm', 'alice');
    await adminDb().doc(`conversations/${cid}/messages/r`).set({
      senderId: 'bob', type: 'text', text: 'yes', deletedAt: null, attachment: null,
      replyTo: { id: 'm', senderId: 'alice', type: 'text', preview: 'hi' },
    });
    await deleteMessage('alice', cid, 'm');
    expect((await adminDb().doc(`conversations/${cid}/messages/r`).get()).data()!.replyTo.preview).toBe('Message deleted');
  });

  it('revokes access left behind for a removed member', async () => {
    const { conversationId: cid } = await createGroup('alice', { name: 'Crew', description: '', memberIds: ['bob', 'cara'] });
    await groupAction('alice', cid, { action: 'removeMember', memberId: 'cara' });
    // Simulate a mirror write that was lost.
    await adminRtdb().ref().update({ [`members/${cid}/cara`]: true, [`access/alice/cara/${cid}`]: true });
    await repairMirror('alice');
    expect((await adminRtdb().ref(`members/${cid}/cara`).get()).exists()).toBe(false);
    expect((await adminRtdb().ref(`access/alice/cara/${cid}`).get()).exists()).toBe(false);
    expect((await adminRtdb().ref(`access/alice/bob/${cid}`).get()).exists()).toBe(true);
  });
});

const exists = async (path: string) => (await adminDb().doc(path).get()).exists;
const mirrored = async (path: string) => (await adminRtdb().ref(path).get()).exists();

describe('revoking live access', () => {
  const crew = () => createGroup('alice', { name: 'Crew', description: '', memberIds: ['bob', 'cara'] }).then((r) => r.conversationId);

  it('clears presence, typing and the waiting record when a removal finishes', async () => {
    const cid = await crew();
    await adminRtdb().ref(`typing/${cid}/cara`).set(Date.now());
    await groupAction('alice', cid, { action: 'removeMember', memberId: 'cara' });
    expect(await mirrored(`members/${cid}/cara`)).toBe(false);
    expect(await mirrored(`typing/${cid}/cara`)).toBe(false);
    expect(await mirrored(`access/alice/cara/${cid}`)).toBe(false);
    expect(await exists(`mirrorRepairs/${cid}`)).toBe(false);
  });

  it('finishes a waiting record left by a request that stopped early', async () => {
    const cid = await crew();
    await groupAction('alice', cid, { action: 'removeMember', memberId: 'cara' });
    // The state left when the membership change is saved but the mirror is not.
    await adminRtdb().ref().update({ [`members/${cid}/cara`]: true, [`access/alice/cara/${cid}`]: true });
    await adminDb().doc(`mirrorRepairs/${cid}`).set({ uids: ['cara'] });
    await drainMirrorRepairs();
    expect(await mirrored(`members/${cid}/cara`)).toBe(false);
    expect(await mirrored(`access/alice/cara/${cid}`)).toBe(false);
    expect(await mirrored(`members/${cid}/bob`)).toBe(true);
    expect(await exists(`mirrorRepairs/${cid}`)).toBe(false);
  });

  it('keeps every real block when someone has blocked more than one page of people', async () => {
    const blocked = Array.from({ length: 520 }, (_, i) => `x${String(i).padStart(3, '0')}`);
    for (let from = 0; from < blocked.length; from += 400) {
      const batch = adminDb().batch();
      for (const id of blocked.slice(from, from + 400)) batch.set(adminDb().doc(`users/alice/blockedUsers/${id}`), {});
      await batch.commit();
    }
    await adminRtdb().ref('blocks/alice').set({ x519: true, stale: true });
    await repairMirror('alice');
    const after = Object.keys((await adminRtdb().ref('blocks/alice').get()).val() ?? {});
    expect(after.sort()).toEqual(blocked);
  });
});

describe('files of messages', () => {
  const record = (cid: string, extra: Record<string, unknown> = {}) => ({
    ownerId: 'alice', purpose: 'attachment', kind: 'image', conversationId: cid, publicId: 'p1', resourceType: 'image',
    deliveryType: 'authenticated', name: 'a.png', mime: 'image/png', bytes: 10, status: 'ready', ...extra,
  });
  const photo = (cid: string) => adminDb().doc(`conversations/${cid}/messages/m`).set({
    senderId: 'alice', type: 'image', text: '', deletedAt: null, replyTo: null,
    attachment: { mediaId: 'file', name: 'a.png', mime: 'image/png', size: 10 },
  });
  beforeEach(() => vi.clearAllMocks());

  it('removes the file of a deleted message', async () => {
    const { conversationId: cid } = await openDirectConversation('alice', 'bob');
    await adminDb().doc('media/file').set(record(cid));
    await photo(cid);
    await deleteMessage('alice', cid, 'm');
    expect(await exists('media/file')).toBe(false);
    expect(cloud.uploader.destroy).toHaveBeenCalledWith('p1', expect.anything());
  });

  it('will not forward a file that is being removed', async () => {
    const from = (await openDirectConversation('alice', 'bob')).conversationId;
    const to = (await openDirectConversation('alice', 'cara')).conversationId;
    await adminDb().doc('media/file').set(record(from, { status: 'retiring' }));
    await photo(from);
    await expect(forwardMessage('alice', { sourceConversationId: from, messageId: 'm', targets: [{ conversationId: to, messageId: 'copy' }] }))
      .rejects.toMatchObject({ status: 404 });
    expect(await exists(`conversations/${to}/messages/copy`)).toBe(false);
  });

  it('does not bring back a record set aside while the upload was being checked', async () => {
    const { conversationId: cid } = await openDirectConversation('alice', 'bob');
    await adminDb().doc('media/file').set(record(cid, { status: 'pending' }));
    cloud.api.resource.mockImplementationOnce(async () => {
      await adminDb().doc('media/file').update({ status: 'retiring' });
      return { bytes: 10, format: 'png' };
    });
    await expect(completeUpload('alice', 'file')).rejects.toMatchObject({ status: 404 });
    expect((await adminDb().doc('media/file').get()).data()!.status).toBe('retiring');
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
