import { beforeEach, describe, expect, it, vi } from 'vitest';

const calls = vi.hoisted(() => ({ deleted: [] as string[], destroy: vi.fn(async () => {}), avoid: vi.fn(), invite: vi.fn() }));

vi.mock('firebase/auth', () => ({ signOut: vi.fn() }));
vi.mock('dexie', () => ({ default: { delete: async (name: string) => { calls.deleted.push(name); } } }));
vi.mock('@/features/chat/outbox', () => ({ stopOutbox: vi.fn() }));
vi.mock('@/features/groups/pending-invite', () => ({ keepInvite: calls.invite }));
vi.mock('@/features/notifications/push', () => ({ disablePush: vi.fn() }));
vi.mock('@/features/presence/presence', () => ({ goOffline: vi.fn() }));
vi.mock('@/lib/indexeddb/db', () => ({ databaseName: (uid: string) => `db-${uid}` }));
vi.mock('@/lib/firebase/client', () => ({ auth: vi.fn(), destroyFirestoreCache: calls.destroy, avoidSavedCache: calls.avoid }));

import { claimCache } from '@/features/auth/sign-out';

const saved = new Map<string, string>();
const owner = () => saved.get('cw:cache-owner');

beforeEach(() => {
  saved.clear();
  calls.deleted.length = 0;
  vi.clearAllMocks();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => saved.get(k) ?? null,
    setItem: (k: string, v: string) => void saved.set(k, v),
    removeItem: (k: string) => void saved.delete(k),
  });
});

describe('another account signing in on the same browser', () => {
  it('keeps what is saved for the same account', async () => {
    await claimCache('alice');
    await claimCache('alice');
    expect(calls.destroy).not.toHaveBeenCalled();
    expect(owner()).toBe('alice');
  });

  it('removes the previous account’s data first', async () => {
    await claimCache('alice');
    await claimCache('bob');
    expect(calls.deleted).toEqual(['db-alice']);
    expect(calls.destroy).toHaveBeenCalledTimes(1);
    expect(calls.invite).toHaveBeenCalledWith(null);
    expect(owner()).toBe('bob');
    expect(calls.avoid).not.toHaveBeenCalled();
  });

  it('does not use the saved cache, and tries again later, when it cannot be removed', async () => {
    await claimCache('alice');
    calls.destroy.mockRejectedValueOnce(new Error('blocked'));
    await claimCache('bob');
    expect(calls.avoid).toHaveBeenCalledTimes(1);
    expect(owner()).toBe('alice');

    await claimCache('bob');
    expect(calls.destroy).toHaveBeenCalledTimes(2);
    expect(owner()).toBe('bob');
  });
});
