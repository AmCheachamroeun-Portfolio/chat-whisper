import { beforeEach, describe, expect, it, vi } from 'vitest';

/** Small stand-ins for the two databases the mirror touches. */
const state = vi.hoisted(() => ({
  firestore: new Map<string, Record<string, unknown>>(),
  rtdb: new Map<string, unknown>(),
  failures: 0,
  writes: 0,
  beforeWrite: null as null | (() => void),
}));

vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { arrayUnion: (...values: string[]) => values, serverTimestamp: () => 'now' },
}));

vi.mock('@/server/firebase-admin', () => {
  const doc = (path: string) => ({
    path,
    get: async () => ({ data: () => state.firestore.get(path), exists: state.firestore.has(path) }),
    set: async (data: Record<string, unknown>) => { state.firestore.set(path, data); },
    delete: async () => { state.firestore.delete(path); },
  });
  return {
    adminDb: () => ({
      collection: (name: string) => ({
        doc: (id: string) => doc(`${name}/${id}`),
        limit: () => ({
          get: async () => ({
            docs: [...state.firestore.keys()].filter((k) => k.startsWith(`${name}/`)).map((path) => ({
              id: path.split('/')[1]!, ref: doc(path), updateTime: undefined, data: () => state.firestore.get(path),
            })),
          }),
        }),
      }),
    }),
    adminRtdb: () => ({
      ref: () => ({
        update: async (updates: Record<string, unknown>) => {
          const interrupt = state.beforeWrite;
          state.beforeWrite = null;
          interrupt?.();
          state.writes += 1;
          if (state.failures > 0) { state.failures -= 1; throw new Error('offline'); }
          for (const [key, value] of Object.entries(updates)) {
            if (value === null) state.rtdb.delete(key); else state.rtdb.set(key, value);
          }
        },
      }),
    }),
  };
});

import { drainMirrorRepairs, syncMembership } from '@/server/mirror';

const setMembers = (...memberIds: string[]) => state.firestore.set('conversations/g1', { memberIds });
const canSee = (viewer: string, target: string) => state.rtdb.has(`access/${target}/${viewer}/g1`);

beforeEach(() => {
  state.firestore.clear();
  state.rtdb.clear();
  state.failures = 0;
  state.writes = 0;
  state.beforeWrite = null;
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

describe('keeping presence access in step with membership', () => {
  it('grants current members access', async () => {
    setMembers('a', 'b');
    await syncMembership('g1', [], ['a', 'b']);
    expect(canSee('a', 'b')).toBe(true);
    expect(canSee('b', 'a')).toBe(true);
  });

  it('retries a passing failure', async () => {
    setMembers('a', 'b');
    state.failures = 2;
    await syncMembership('g1', [], ['a', 'b']);
    expect(canSee('a', 'b')).toBe(true);
    expect(state.firestore.has('mirrorRepairs/g1')).toBe(false);
  });

  it('records a removal that could not be written and completes it later', async () => {
    setMembers('a', 'b', 'c');
    await syncMembership('g1', [], ['a', 'b', 'c']);
    setMembers('a', 'b');
    state.failures = 3;
    await syncMembership('g1', ['a', 'b', 'c'], ['a', 'b']);
    expect(canSee('c', 'a')).toBe(true); // still stale
    expect(state.firestore.has('mirrorRepairs/g1')).toBe(true);

    await drainMirrorRepairs();
    expect(canSee('c', 'a')).toBe(false);
    expect(canSee('a', 'c')).toBe(false);
    expect(state.rtdb.has('members/g1/c')).toBe(false);
    expect(canSee('a', 'b')).toBe(true);
    expect(state.firestore.has('mirrorRepairs/g1')).toBe(false);
  });

  it('does not restore access when a removal lands while an older update is being written', async () => {
    setMembers('a', 'b', 'c');
    // c is removed after the request read the member list but before it writes.
    state.beforeWrite = () => setMembers('a', 'b');
    await syncMembership('g1', [], ['a', 'b', 'c']);
    expect(state.rtdb.has('members/g1/c')).toBe(false);
    expect(canSee('c', 'a')).toBe(false);
    expect(canSee('a', 'b')).toBe(true);
  });

  it('ignores a stale member list passed in by a slow request', async () => {
    setMembers('a', 'b');
    await syncMembership('g1', ['a', 'b'], ['a', 'b', 'c']);
    expect(state.rtdb.has('members/g1/c')).toBe(false);
    expect(canSee('c', 'a')).toBe(false);
  });
});
