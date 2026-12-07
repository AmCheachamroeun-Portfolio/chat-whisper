import { beforeEach, describe, expect, it, vi } from 'vitest';
import { documents, interruptions } from '../stubs/fake-admin-firestore';

/** The Realtime Database mirror that presence and typing rules read. */
const mirror = vi.hoisted(() => new Map<string, unknown>());

vi.mock('firebase-admin/firestore', async () => {
  const { FieldValue } = await import('../stubs/fake-admin-firestore');
  return { FieldValue, Timestamp: { fromMillis: (ms: number) => ms, now: () => 1 } };
});
vi.mock('@/server/firebase-admin', async () => {
  const { fakeDb } = await import('../stubs/fake-admin-firestore');
  const under = (path: string) => [...mirror.keys()].filter((key) => key.startsWith(`${path}/`));
  return {
    adminDb: () => fakeDb,
    adminAuth: () => ({ deleteUser: async () => {}, revokeRefreshTokens: async () => {} }),
    adminRtdb: () => ({
      ref: (path = '') => ({
        get: async () => {
          const children = under(path).map((key) => [key.slice(path.length + 1), mirror.get(key)]);
          return { val: () => (children.length ? Object.fromEntries(children) : null) };
        },
        set: async (value: unknown) => { if (value === null) mirror.delete(path); else mirror.set(path, value); },
        update: async (updates: Record<string, unknown>) => {
          for (const [key, value] of Object.entries(updates)) {
            if (value === null) { mirror.delete(key); under(key).forEach((k) => mirror.delete(k)); }
            else mirror.set(key, value);
          }
        },
      }),
    }),
  };
});
vi.mock('@/server/services/media', () => ({ releaseMedia: vi.fn(), releaseConversationMedia: vi.fn(), avatarUrlFor: vi.fn() }));
vi.mock('@/server/services/push', () => ({ removeAllDevices: vi.fn() }));
vi.mock('@/server/services/reports', () => ({ deleteReportsBy: vi.fn() }));

import { drainMirrorRepairs, mirrorUpdates, syncMembership } from '@/server/mirror';
import { deleteAccount } from '@/server/services/account';
import { repairMirror } from '@/server/services/conversations';
import { groupAction } from '@/server/services/groups';

const people = ['alice', 'bob', 'cara'];

beforeEach(async () => {
  documents.clear();
  mirror.clear();
  interruptions.afterNextCommit = false;
  vi.spyOn(console, 'error').mockImplementation(() => {});
  for (const uid of people) documents.set(`publicProfiles/${uid}`, { displayName: uid, username: uid });
  documents.set('conversations/g1', { type: 'group', name: 'Crew', memberIds: people, messageCount: 1, lastActivityAt: 1, locked: false });
  people.forEach((uid, i) => documents.set(`conversations/g1/members/${uid}`, { uid, role: i ? 'member' : 'owner', joinedAt: { toMillis: () => i } }));
  await syncMembership('g1', [], people);
});

const canType = (uid: string) => mirror.has(`members/g1/${uid}`);
const canSee = (viewer: string, target: string) => mirror.has(`access/${target}/${viewer}/g1`);

function expectRevoked(uid: string) {
  expect(canType(uid)).toBe(false);
  for (const other of people.filter((p) => p !== uid)) {
    expect(canSee(uid, other)).toBe(false);
    expect(canSee(other, uid)).toBe(false);
  }
}

describe('access is still taken away when a request stops half way', () => {
  it('after removing a member', async () => {
    expect(canSee('cara', 'alice')).toBe(true);
    interruptions.afterNextCommit = true;
    await expect(groupAction('alice', 'g1', { action: 'removeMember', memberId: 'cara' })).rejects.toThrow('stopped');
    expect(canType('cara')).toBe(true); // the mirror was never written
    expect(documents.has('mirrorRepairs/g1')).toBe(true);

    await drainMirrorRepairs();
    expectRevoked('cara');
    expect(canSee('alice', 'bob')).toBe(true);
    expect(documents.has('mirrorRepairs/g1')).toBe(false);
  });

  it('after someone leaves', async () => {
    interruptions.afterNextCommit = true;
    await expect(groupAction('bob', 'g1', { action: 'leave' })).rejects.toThrow('stopped');
    await drainMirrorRepairs();
    expectRevoked('bob');
  });

  it('during account deletion, even though a retry no longer finds the conversation', async () => {
    interruptions.afterNextCommit = true;
    await expect(deleteAccount('cara')).rejects.toThrow('stopped');
    expect(canType('cara')).toBe(true);
    await deleteAccount('cara');
    expectRevoked('cara');
    expect(documents.has('mirrorRepairs/g1')).toBe(false);
  });

  it('leaves no record behind when the request finishes normally', async () => {
    await groupAction('alice', 'g1', { action: 'removeMember', memberId: 'cara' });
    expectRevoked('cara');
    expect(documents.has('mirrorRepairs/g1')).toBe(false);
  });

  it('also clears someone named only in a waiting record when a later change is synced', async () => {
    interruptions.afterNextCommit = true;
    await expect(groupAction('alice', 'g1', { action: 'removeMember', memberId: 'cara' })).rejects.toThrow();
    await groupAction('alice', 'g1', { action: 'removeMember', memberId: 'bob' });
    expectRevoked('cara');
    expectRevoked('bob');
  });
});

describe('repairing one person’s own mirror', () => {
  const blockedName = (i: number) => `person-${String(i).padStart(4, '0')}`;

  it('keeps every block when there are more than one page of them', async () => {
    for (let i = 0; i < 1100; i += 1) documents.set(`users/alice/blockedUsers/${blockedName(i)}`, {});
    mirror.set(`blocks/alice/${blockedName(1050)}`, true);
    mirror.set('blocks/alice/unblocked-long-ago', true);
    await repairMirror('alice');
    expect(mirror.has(`blocks/alice/${blockedName(1050)}`)).toBe(true);
    expect(mirror.has(`blocks/alice/${blockedName(1099)}`)).toBe(true);
    expect(mirror.has('blocks/alice/unblocked-long-ago')).toBe(false);
  });

  it('removes presence access for a membership that has ended', async () => {
    documents.set('conversations/g1', { ...documents.get('conversations/g1'), memberIds: ['alice', 'bob'] });
    mirror.set('members/g1/cara', true);
    await repairMirror('alice');
    expect(canType('cara')).toBe(false);
    expect(mirrorUpdates('g1', ['cara'], [])).toMatchObject({ 'members/g1/cara': null, 'typing/g1/cara': null });
  });
});
