import { beforeEach, describe, expect, it, vi } from 'vitest';
import { documents } from '../stubs/fake-admin-firestore';

const destroy = vi.hoisted(() => vi.fn(async () => ({ result: 'ok' })));
vi.mock('firebase-admin/firestore', async () => {
  const { FieldValue } = await import('../stubs/fake-admin-firestore');
  return { FieldValue };
});
vi.mock('@/server/firebase-admin', async () => {
  const { fakeDb } = await import('../stubs/fake-admin-firestore');
  return { adminDb: () => fakeDb };
});
vi.mock('@/server/cloudinary', () => ({ cloudinaryClient: () => ({ sdk: { uploader: { destroy } }, env: {} }) }));

import { releaseConversationMedia } from '@/server/services/media';

const asset = (cid: string, publicId: string) => ({ conversationId: cid, publicId, resourceType: 'image', deliveryType: 'authenticated' });

beforeEach(() => {
  documents.clear();
  destroy.mockClear();
});

describe('deleting a whole conversation', () => {
  it('removes its files and records, but not another conversation’s', async () => {
    documents.set('media/a', asset('c1', 'p1'));
    documents.set('media/b', asset('c1', 'p2'));
    documents.set('media/z', asset('c2', 'other'));
    await releaseConversationMedia('c1');
    expect(documents.has('media/a')).toBe(false);
    expect(documents.has('media/b')).toBe(false);
    expect(documents.has('media/z')).toBe(true);
    expect(destroy).toHaveBeenCalledTimes(2);
    expect(destroy).not.toHaveBeenCalledWith('other', expect.anything());
  });

  it('keeps a file that a forwarded copy elsewhere still uses', async () => {
    documents.set('media/a', asset('c1', 'shared'));
    documents.set('media/copy', asset('c2', 'shared'));
    await releaseConversationMedia('c1');
    expect(documents.has('media/a')).toBe(false);
    expect(documents.has('media/copy')).toBe(true);
    expect(destroy).not.toHaveBeenCalled();
  });

  it('does nothing for a conversation without files', async () => {
    await releaseConversationMedia('empty');
    expect(destroy).not.toHaveBeenCalled();
  });
});
