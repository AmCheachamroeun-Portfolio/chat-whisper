import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createCleaner } from '../../scripts/lib/cleanup.mjs';
import { documents, fakeDb } from '../stubs/fake-admin-firestore';

const DAY = 86_400_000;
const NOW = 1_800_000_000_000;
const at = (ms: number) => ({ toMillis: () => ms });
const destroy = vi.fn(async (publicId: string) => ({ result: publicId.startsWith('refused') ? 'error' : 'ok' }));

const cleaner = (remove: boolean) => createCleaner({
  db: fakeDb, cloudinary: { uploader: { destroy } }, Timestamp: { fromMillis: at },
  projectId: 'demo-chatwhisper', remove, now: () => NOW, log: () => {}, warn: () => {},
});

function record(id: string, ageDays: number, extra: Record<string, unknown> = {}) {
  documents.set(`media/${id}`, {
    purpose: 'attachment', kind: 'image', conversationId: 'c1', publicId: id, resourceType: 'image',
    deliveryType: 'authenticated', bytes: 10, status: 'ready', createdAt: at(NOW - ageDays * DAY), ...extra,
  });
}
const sentIn = (cid: string, mediaId: string) => documents.set(`conversations/${cid}/messages/for-${mediaId}`, { attachment: { mediaId } });
const kept = (id: string) => documents.has(`media/${id}`);
const sweep = (remove: boolean) => cleaner(remove).cleanUnreferenced({ days: 60, max: 5000 });

beforeEach(() => {
  documents.clear();
  destroy.mockClear();
});

describe('uploads that nothing points to', () => {
  beforeEach(() => {
    record('unsent', 90);
    record('sent', 90);
    sentIn('c1', 'sent');
    record('recent', 10);
    record('avatar', 90, { purpose: 'avatar', conversationId: null });
    documents.set('publicProfiles/alice', { avatarMediaId: 'avatar' });
    record('group-photo', 90, { purpose: 'groupAvatar' });
    documents.set('conversations/c1', { avatarMediaId: 'group-photo' });
    record('unknown-kind', 90, { purpose: 'something-new' });
  });

  it('only lists them in a preview', async () => {
    await expect(sweep(false)).resolves.toMatchObject({ listed: 1, removed: 0, files: 0 });
    expect(destroy).not.toHaveBeenCalled();
    expect(documents.get('media/unsent')).toMatchObject({ status: 'ready' });
  });

  it('removes a completed upload that was never sent, and nothing in use or recent', async () => {
    await expect(sweep(true)).resolves.toMatchObject({ removed: 1, files: 1 });
    expect(kept('unsent')).toBe(false);
    for (const id of ['sent', 'recent', 'avatar', 'group-photo', 'unknown-kind']) expect(kept(id)).toBe(true);
    expect(destroy).toHaveBeenCalledTimes(1);
  });

  it('keeps a file that a forwarded copy in another conversation uses', async () => {
    record('original', 90, { publicId: 'shared' });
    record('forwarded', 90, { publicId: 'shared', conversationId: 'c2' });
    sentIn('c2', 'forwarded');
    await sweep(true);
    expect(kept('original')).toBe(false);
    expect(kept('forwarded')).toBe(true);
    expect(destroy).not.toHaveBeenCalledWith('shared', expect.anything());
  });

  it('keeps the record, usable again, when the file host refuses', async () => {
    record('refused-1', 90);
    await sweep(true);
    expect(documents.get('media/refused-1')).toMatchObject({ status: 'ready' });
  });

  it('never makes a record that was already set aside usable again just because removal failed', async () => {
    record('refused-2', 90, { status: 'retiring' });
    await sweep(true);
    expect(documents.get('media/refused-2')).toMatchObject({ status: 'retiring' });
  });

  it('restores a record that was set aside but turns out to be in use', async () => {
    record('interrupted', 90, { status: 'retiring' });
    sentIn('c1', 'interrupted');
    await sweep(true);
    expect(documents.get('media/interrupted')).toMatchObject({ status: 'ready' });
  });
});

describe('uploads that were never finished', () => {
  beforeEach(() => {
    record('abandoned', 3, { status: 'pending' });
    record('in-progress', 0, { status: 'pending' });
    record('finished', 3);
  });

  it('only lists them in a preview', async () => {
    await expect(cleaner(false).cleanUnfinished({ hours: 48 })).resolves.toEqual({ found: 1, removed: 0 });
    expect(destroy).not.toHaveBeenCalled();
  });

  it('removes only the old unfinished one', async () => {
    await cleaner(true).cleanUnfinished({ hours: 48 });
    expect(kept('abandoned')).toBe(false);
    expect(kept('in-progress')).toBe(true);
    expect(kept('finished')).toBe(true);
  });

  it('sets a record aside before touching its file, so it cannot be completed in between', async () => {
    destroy.mockImplementationOnce(async () => {
      expect(documents.get('media/abandoned')).toMatchObject({ status: 'retiring' });
      return { result: 'ok' };
    });
    await cleaner(true).cleanUnfinished({ hours: 48 });
    expect(destroy).toHaveBeenCalledTimes(1);
  });

  it('puts it back when removal fails, to be tried again', async () => {
    destroy.mockRejectedValueOnce(new Error('offline'));
    await cleaner(true).cleanUnfinished({ hours: 48 });
    expect(documents.get('media/abandoned')).toMatchObject({ status: 'pending' });
  });
});
