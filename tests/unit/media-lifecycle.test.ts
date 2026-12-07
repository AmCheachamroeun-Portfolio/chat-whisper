import { beforeEach, describe, expect, it, vi } from 'vitest';
import { documents } from '../stubs/fake-admin-firestore';

const sdk = vi.hoisted(() => ({
  uploader: { destroy: vi.fn(async () => ({ result: 'ok' })) },
  api: { resource: vi.fn(async (): Promise<Record<string, unknown>> => ({ bytes: 100, format: 'png' })) },
  utils: { private_download_url: vi.fn(() => 'https://api.cloudinary.test/signed') },
}));
/** Makes the next batched write fail, as a passing database error would. */
const faults = vi.hoisted(() => ({ batch: false }));

vi.mock('firebase-admin/firestore', async () => {
  const { FieldValue } = await import('../stubs/fake-admin-firestore');
  return { FieldValue, Timestamp: { fromMillis: (ms: number) => ms, now: () => 1 } };
});
vi.mock('@/server/firebase-admin', async () => {
  const { fakeDb } = await import('../stubs/fake-admin-firestore');
  return {
    adminDb: () => ({
      ...fakeDb,
      batch: () => ({ ...fakeDb.batch(), commit: async () => { if (faults.batch) { faults.batch = false; throw new Error('unavailable'); } } }),
    }),
  };
});
vi.mock('@/server/cloudinary', () => ({ cloudinaryClient: () => ({ sdk, env: {} }) }));

import { accessMedia, completeUpload } from '@/server/services/media';
import { deleteMessage, forwardMessage } from '@/server/services/messages';

const get = (path: string) => documents.get(path);
const file = (extra: Record<string, unknown> = {}) => ({
  ownerId: 'alice', purpose: 'attachment', kind: 'image', conversationId: 'c1', publicId: 'p1', resourceType: 'image',
  deliveryType: 'authenticated', name: 'a.png', mime: 'image/png', bytes: 100, format: 'png', status: 'ready', ...extra,
});
const message = (extra: Record<string, unknown> = {}) => ({
  senderId: 'alice', type: 'image', text: '', deletedAt: null, replyTo: null,
  attachment: { mediaId: 'm', name: 'a.png', mime: 'image/png', size: 100 }, ...extra,
});

beforeEach(() => {
  documents.clear();
  vi.clearAllMocks();
  faults.batch = false;
  vi.spyOn(console, 'error').mockImplementation(() => {});
  for (const cid of ['c1', 'c2']) {
    documents.set(`conversations/${cid}`, { type: 'direct', memberIds: ['alice', 'bob'], messageCount: 1, locked: false });
    documents.set(`conversations/${cid}/members/alice`, { uid: 'alice', role: 'member' });
  }
  documents.set('media/m', file());
  documents.set('conversations/c1/messages/photo', message());
});

describe('the file of a deleted message', () => {
  it('is destroyed and its record removed', async () => {
    await deleteMessage('alice', 'c1', 'photo');
    expect(get('media/m')).toBeUndefined();
    expect(sdk.uploader.destroy).toHaveBeenCalledWith('p1', expect.anything());
  });

  it('cannot be opened even if the request stops before removing it', async () => {
    const { interruptions } = await import('../stubs/fake-admin-firestore');
    interruptions.afterNextCommit = true;
    await expect(deleteMessage('alice', 'c1', 'photo')).rejects.toThrow('stopped');
    expect(get('media/m')).toMatchObject({ status: 'retiring' });
    await expect(accessMedia('bob', 'm', false)).rejects.toMatchObject({ status: 404 });
    expect(sdk.utils.private_download_url).not.toHaveBeenCalled();
  });

  it('is still removed when clearing quoted text fails', async () => {
    documents.set('conversations/c1/messages/reply', message({ type: 'text', attachment: null, replyTo: { id: 'photo', preview: 'Photo' } }));
    faults.batch = true;
    await expect(deleteMessage('alice', 'c1', 'photo')).rejects.toThrow('unavailable');
    expect(get('media/m')).toBeUndefined();
  });

  it('is kept while a forwarded copy still uses it', async () => {
    documents.set('media/copy', file({ conversationId: 'c2' }));
    await deleteMessage('alice', 'c1', 'photo');
    expect(get('media/m')).toBeUndefined();
    expect(get('media/copy')).toMatchObject({ status: 'ready' });
    expect(sdk.uploader.destroy).not.toHaveBeenCalled();
  });

  it('never touches a record that belongs to another conversation', async () => {
    documents.set('media/m', file({ conversationId: 'c2' }));
    await deleteMessage('alice', 'c1', 'photo');
    expect(get('media/m')).toMatchObject({ status: 'ready' });
    expect(sdk.uploader.destroy).not.toHaveBeenCalled();
  });
});

describe('finishing an upload', () => {
  beforeEach(() => documents.set('media/u', file({ status: 'pending' })));

  it('marks a checked file ready, using the size the host reports', async () => {
    sdk.api.resource.mockResolvedValueOnce({ bytes: 321, format: 'png', width: 4, height: 3 });
    await expect(completeUpload('alice', 'u')).resolves.toMatchObject({ attachment: { size: 321, width: 4 } });
    expect(get('media/u')).toMatchObject({ status: 'ready', bytes: 321 });
  });

  it('does not revive a record set aside while the file was being checked', async () => {
    sdk.api.resource.mockImplementationOnce(async () => {
      documents.set('media/u', file({ status: 'retiring' }));
      return { bytes: 100, format: 'png' };
    });
    await expect(completeUpload('alice', 'u')).rejects.toMatchObject({ status: 404 });
    expect(get('media/u')).toMatchObject({ status: 'retiring' });
  });

  it('refuses someone else’s upload', async () => {
    await expect(completeUpload('bob', 'u')).rejects.toMatchObject({ status: 404 });
    expect(sdk.api.resource).not.toHaveBeenCalled();
  });

  it('removes a file that is larger than allowed, whatever was claimed', async () => {
    sdk.api.resource.mockResolvedValueOnce({ bytes: 500 * 1024 * 1024, format: 'png' });
    await expect(completeUpload('alice', 'u')).rejects.toMatchObject({ status: 413 });
    expect(get('media/u')).toBeUndefined();
    expect(sdk.uploader.destroy).toHaveBeenCalled();
  });
});

describe('forwarding a file', () => {
  const forward = () => forwardMessage('alice', { sourceConversationId: 'c1', messageId: 'photo', targets: [{ conversationId: 'c2', messageId: 'copy' }] });

  it('gives the other conversation its own record for the same file', async () => {
    await forward();
    const copied = (get('conversations/c2/messages/copy') as { attachment: { mediaId: string } }).attachment.mediaId;
    expect(copied).not.toBe('m');
    expect(get(`media/${copied}`)).toMatchObject({ conversationId: 'c2', publicId: 'p1', status: 'ready' });
  });

  it.each(['pending', 'retiring'])('refuses a file that is %s', async (status) => {
    documents.set('media/m', file({ status }));
    await expect(forward()).rejects.toMatchObject({ status: 404 });
    expect(get('conversations/c2/messages/copy')).toBeUndefined();
  });
});
