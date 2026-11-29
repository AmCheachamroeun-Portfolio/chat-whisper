import { beforeEach, describe, expect, it, vi } from 'vitest';

/** A minimal stand-in for the two document reads this service makes. */
const store = vi.hoisted(() => new Map<string, Record<string, unknown>>());
const sdk = vi.hoisted(() => ({
  utils: { private_download_url: vi.fn(() => 'https://api.cloudinary.test/signed'), api_sign_request: vi.fn(() => 'signature') },
}));

vi.mock('@/server/firebase-admin', () => {
  const doc = (path: string) => ({ id: 'new-media', path, get: async () => ({ data: () => store.get(path), exists: store.has(path) }), create: async (data: Record<string, unknown>) => { store.set(`${path}/new-media`, data); }, collection: (name: string) => ({ doc: (id: string) => doc(`${path}/${name}/${id}`) }) });
  return {
    adminDb: () => ({
      collection: (name: string) => ({ doc: (id?: string) => doc(id ? `${name}/${id}` : name) }),
      getAll: async (...refs: Array<{ get: () => Promise<unknown> }>) => Promise.all(refs.map((r) => r.get())),
    }),
  };
});
vi.mock('@/server/cloudinary', () => ({
  cloudinaryClient: () => ({ sdk, env: { CLOUDINARY_CLOUD_NAME: 'test-cloud', CLOUDINARY_API_KEY: 'test-key', CLOUDINARY_API_SECRET: 'test-secret' } }),
}));

import { accessMedia, avatarUrlFor, signUpload } from '@/server/services/media';

beforeEach(() => {
  store.clear();
  vi.clearAllMocks();
  store.set('media/m1', { status: 'ready', purpose: 'attachment', conversationId: 'c1', publicId: 'p', format: 'png', resourceType: 'image', deliveryType: 'authenticated', ownerId: 'alice' });
  store.set('conversations/c1', { memberIds: ['alice', 'bob'], type: 'direct', locked: false });
});

describe('private media', () => {
  it('issues a short-lived link to a conversation member', async () => {
    const before = Date.now();
    const result = await accessMedia('bob', 'm1', false);
    expect(result.url).toBe('https://api.cloudinary.test/signed');
    expect(result.expiresAt - before).toBeLessThanOrEqual(600_000);
  });

  it('answers outsiders and unknown files identically', async () => {
    const refusal = (id: string) => accessMedia('mallory', id, false).then(
      () => null, (e: { status: number; message: string }) => [e.status, e.message] as const);
    const outsider = await refusal('m1');
    const unknown = await refusal('nope');
    expect(outsider).toEqual(unknown);
    expect(outsider?.[0]).toBe(404);
    expect(sdk.utils.private_download_url).not.toHaveBeenCalled();
  });

  it('refuses access once someone has left', async () => {
    store.set('conversations/c1', { memberIds: ['alice'] });
    await expect(accessMedia('bob', 'm1', false)).rejects.toMatchObject({ status: 404 });
  });

  it('will not sign an upload into someone else’s conversation', async () => {
    await expect(signUpload('mallory', { purpose: 'attachment', kind: 'image', conversationId: 'c1', name: 'a.png', mime: 'image/png', size: 1 })).rejects.toMatchObject({ status: 403 });
    expect(sdk.utils.api_sign_request).not.toHaveBeenCalled();
  });

  it('signs chat attachments as private and never returns the secret', async () => {
    const signed = await signUpload('alice', { purpose: 'attachment', kind: 'image', conversationId: 'c1', name: 'a.png', mime: 'image/png', size: 1 });
    expect(signed.fields).toMatchObject({ type: 'authenticated' });
    expect(JSON.stringify(signed)).not.toContain('test-secret');
  });

  it('only accepts an avatar the caller uploaded for that purpose', async () => {
    await expect(avatarUrlFor('bob', 'm1', 'avatar')).rejects.toMatchObject({ status: 400 });
    await expect(avatarUrlFor('alice', 'm1', 'avatar')).rejects.toMatchObject({ status: 400 });
  });
});
