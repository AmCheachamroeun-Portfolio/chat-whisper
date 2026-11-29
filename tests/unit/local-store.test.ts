import 'fake-indexeddb/auto';
import Dexie from 'dexie';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { databaseName, memoryStore, openLocalStore, OUTBOX_TTL_MS, type OutboxItem } from '@/lib/indexeddb/db';

const item = (id: string, createdAt = Date.now()): OutboxItem => ({
  id, conversationId: 'c', type: 'text', text: id, replyTo: null, attachment: null, createdAt, status: 'queued',
});

afterEach(async () => {
  vi.useRealTimers();
  await Promise.all(['alice', 'bob'].map((uid) => Dexie.delete(databaseName(uid))));
});

describe('local store', () => {
  it('keeps each account’s drafts and unsent messages separate', async () => {
    const alice = await openLocalStore('alice');
    await alice.saveDraft('c', 'private draft');
    await alice.putOutbox(item('1'));
    const bob = await openLocalStore('bob');
    expect(await bob.getDraft('c')).toBe('');
    expect(await bob.listOutbox()).toEqual([]);
  });

  it('survives reopening and keeps send order', async () => {
    const first = await openLocalStore('alice');
    await first.putOutbox(item('b', Date.now() + 5));
    await first.putOutbox(item('a'));
    const again = await openLocalStore('alice');
    expect((await again.listOutbox()).map((i) => i.id)).toEqual(['a', 'b']);
  });

  it('stores one entry per message ID', async () => {
    const store = await openLocalStore('alice');
    await store.putOutbox(item('1'));
    await store.putOutbox({ ...item('1'), status: 'failed' });
    expect(await store.listOutbox()).toHaveLength(1);
  });

  it('expires stale entries and removes empty drafts', async () => {
    const store = await openLocalStore('alice');
    await store.putOutbox(item('old', Date.now() - OUTBOX_TTL_MS - 1000));
    await store.saveDraft('c', 'x');
    await store.saveDraft('c', '');
    expect(await store.getDraft('c')).toBe('');
    expect(await (await openLocalStore('alice')).listOutbox()).toEqual([]);
  });

  it('deletes everything on destroy', async () => {
    const store = await openLocalStore('alice');
    await store.saveDraft('c', 'x');
    await store.destroy();
    expect(await (await openLocalStore('alice')).getDraft('c')).toBe('');
  });

  it('works in memory when IndexedDB is not usable', async () => {
    const store = memoryStore();
    await store.saveDraft('c', 'hi');
    expect(store.persistent).toBe(false);
    expect(await store.getDraft('c')).toBe('hi');
  });
});
