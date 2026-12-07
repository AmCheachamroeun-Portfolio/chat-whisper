import { beforeEach, describe, expect, it, vi } from 'vitest';
import { documents } from '../stubs/fake-admin-firestore';
import { stamp } from '../stubs/fake-timestamp';

vi.mock('firebase-admin/firestore', async () => {
  const { FieldValue } = await import('../stubs/fake-admin-firestore');
  const { Timestamp } = await import('../stubs/fake-timestamp');
  return { FieldValue, Timestamp };
});
vi.mock('@/server/firebase-admin', async () => {
  const { fakeDb } = await import('../stubs/fake-admin-firestore');
  return { adminDb: () => fakeDb };
});
vi.mock('@/server/mirror', () => ({ syncMembership: vi.fn(), drainMirrorRepairs: vi.fn(), queueMirrorRepair: vi.fn() }));

import { LIMITS } from '@/lib/constants';
import { syncMembership } from '@/server/mirror';
import { createGroup } from '@/server/services/groups';
import { createInvite, joinByInvite, listInvites, previewInvite, revokeInvite } from '@/server/services/invites';

const group = () => documents.get('conversations/g1')!;
const invitePath = () => [...documents.keys()].find((key) => key.startsWith('conversations/g1/invites/'))!;
const make = (by = 'alice', maxUses: number | null = null) => createInvite(by, 'g1', { days: 7, maxUses });
const unusable = { status: 404, message: 'That invite link is no longer valid.' };
const join = (uid: string, code: string) => joinByInvite(uid, code);

beforeEach(() => {
  documents.clear();
  vi.clearAllMocks();
  for (const uid of ['alice', 'adam', 'bob', 'cara', 'dan']) {
    documents.set(`publicProfiles/${uid}`, { displayName: uid, username: uid });
  }
  documents.set('conversations/g1', { type: 'group', name: 'Crew', description: '', memberIds: ['alice', 'adam', 'bob'], messageCount: 3 });
  for (const [uid, role] of [['alice', 'owner'], ['adam', 'admin'], ['bob', 'member']]) {
    documents.set(`conversations/g1/members/${uid}`, { uid, role });
  }
});

describe('managing invite links', () => {
  it('is for the owner and admins only', async () => {
    await expect(make('bob')).rejects.toMatchObject({ status: 403 });
    await expect(make('cara')).rejects.toMatchObject({ status: 404 });
    await expect(listInvites('bob', 'g1')).rejects.toMatchObject({ status: 403 });
    await make('adam');
    expect((await listInvites('alice', 'g1')).invites).toHaveLength(1);
  });

  it('never stores the secret that makes a link work', async () => {
    const { code, invite } = await make();
    const secret = code.split('.')[1]!;
    const stored = JSON.stringify([...documents.entries()]);
    expect(stored).not.toContain(secret);
    expect(invite.id).not.toBe(secret);
  });

  it('limits live links, and frees a place when one is revoked or runs out', async () => {
    const made: string[] = [];
    for (let i = 0; i < LIMITS.activeInvites; i += 1) made.push((await make()).invite.id);
    await expect(make()).rejects.toMatchObject({ status: 409, code: 'too_many_invites' });
    await revokeInvite('alice', 'g1', made[0]!);
    await make();
    documents.get(`conversations/g1/invites/${made[1]}`)!.expiresAt = stamp(Date.now() - 1);
    await make();
    expect((await listInvites('alice', 'g1')).invites).toHaveLength(LIMITS.activeInvites);
  });
});

describe('joining with a link', () => {
  it('shows the group first without using up the link', async () => {
    const { code } = await make('alice', 1);
    expect(await previewInvite('cara', code)).toMatchObject({ name: 'Crew', memberCount: 3, conversationId: null });
    expect(documents.get(invitePath())!.uses).toBe(0);
    expect(group().memberIds).not.toContain('cara');
  });

  it('adds the person once, as an ordinary member with nothing unread from before', async () => {
    const { code } = await make();
    await expect(join('cara', code)).resolves.toEqual({ conversationId: 'g1' });
    await join('cara', code);
    expect(group().memberIds).toEqual(['alice', 'adam', 'bob', 'cara']);
    expect(documents.get('conversations/g1/members/cara')).toMatchObject({ role: 'member' });
    expect(documents.get('users/cara/readStates/g1')).toMatchObject({ readCount: 4 });
    expect(documents.get(invitePath())!.uses).toBe(1);
    expect(syncMembership).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['revoked', { revoked: true }],
    ['expired', { expiresAt: stamp(Date.now() - 1) }],
    ['used up', { maxUses: 1, uses: 1 }],
  ])('refuses a link that is %s', async (_label, change) => {
    const { code } = await make();
    Object.assign(documents.get(invitePath())!, change);
    await expect(join('cara', code)).rejects.toMatchObject(unusable);
    await expect(previewInvite('cara', code)).rejects.toMatchObject(unusable);
    expect(group().memberIds).not.toContain('cara');
  });

  it('gives the same answer for a wrong secret or a group that does not exist', async () => {
    const { code } = await make();
    await expect(join('cara', `g1.${'x'.repeat(43)}`)).rejects.toMatchObject(unusable);
    await expect(join('cara', `nowhere.${code.split('.')[1]}`)).rejects.toMatchObject(unusable);
  });

  it('refuses someone who was removed, even with a fresh link', async () => {
    documents.set('conversations/g1/removed/cara', {});
    await expect(join('cara', (await make()).code)).rejects.toMatchObject(unusable);
  });

  it('stops working once its creator may no longer manage links', async () => {
    const { code } = await make('adam');
    documents.get('conversations/g1/members/adam')!.role = 'member';
    await expect(join('cara', code)).rejects.toMatchObject(unusable);
    documents.delete('conversations/g1/members/adam');
    await expect(join('cara', code)).rejects.toMatchObject(unusable);
  });

  it.each([
    ['the joiner blocked the creator', 'users/cara/blockedUsers/adam'],
    ['the creator blocked the joiner', 'users/adam/blockedUsers/cara'],
    ['the owner blocked the joiner', 'users/alice/blockedUsers/cara'],
    ['the joiner blocked the owner', 'users/cara/blockedUsers/alice'],
  ])('is refused when %s', async (_label, block) => {
    const { code } = await make('adam');
    documents.set(block, {});
    await expect(join('cara', code)).rejects.toMatchObject(unusable);
  });

  it('is not refused because of a block with an ordinary member', async () => {
    const { code } = await make();
    documents.set('users/bob/blockedUsers/cara', {});
    await expect(join('cara', code)).resolves.toBeDefined();
  });

  it('says when the group is full', async () => {
    const { code } = await make();
    group().memberIds = Array.from({ length: LIMITS.groupMembers }, (_, i) => `p${i}`);
    await expect(join('cara', code)).rejects.toMatchObject({ status: 409, code: 'group_full' });
  });
});

describe('an account that has not finished setting up its profile', () => {
  const refused = { status: 404, message: 'Finish setting up your profile first.' };

  it('cannot join a group with a link', async () => {
    const { code } = await make();
    await expect(join('ghost', code)).rejects.toMatchObject(refused);
    expect(group().memberIds).not.toContain('ghost');
    expect(documents.get(invitePath())!.uses).toBe(0);
  });

  it('cannot start a group', async () => {
    documents.set('users/bob', { preferences: {} });
    await expect(createGroup('ghost', { name: 'Anon', description: '', memberIds: ['bob'] })).rejects.toMatchObject(refused);
    expect([...documents.values()].some((d) => d.createdBy === 'ghost')).toBe(false);
  });
});
