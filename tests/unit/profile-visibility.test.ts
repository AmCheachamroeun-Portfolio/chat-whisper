import { beforeEach, describe, expect, it, vi } from 'vitest';
import { documents } from '../stubs/fake-admin-firestore';

vi.mock('firebase-admin/firestore', async () => {
  const { FieldValue } = await import('../stubs/fake-admin-firestore');
  return { FieldValue };
});
vi.mock('@/server/firebase-admin', async () => {
  const { fakeDb } = await import('../stubs/fake-admin-firestore');
  return { adminDb: () => fakeDb };
});
vi.mock('@/server/services/media', () => ({ releaseMedia: vi.fn(), avatarUrlFor: vi.fn() }));

import { updateProfileSchema } from '@/lib/validation/schemas';
import { createProfile, legacyDiscoverable, settleProfileDefaults, updateProfile } from '@/server/services/profiles';

beforeEach(() => documents.clear());

/** A profile as accounts made before the search setting have it: no `discoverable` field. */
function legacyAccount(uid: string, preferences?: Record<string, unknown>): void {
  documents.set(`publicProfiles/${uid}`, { username: uid, displayName: uid, bio: '', avatarUrl: null, avatarMediaId: null });
  documents.set(`users/${uid}`, { email: `${uid}@example.com`, ...(preferences ? { preferences } : {}) });
}

describe('profiles made before the search setting', () => {
  it('become findable again, as they were before the setting existed', async () => {
    legacyAccount('ana', { showOnline: true });
    expect(await settleProfileDefaults('ana')).toEqual({ discoverable: true, changed: true });
    expect(documents.get('publicProfiles/ana')).toMatchObject({ discoverable: true, username: 'ana' });
  });

  it('also when the account has no preferences saved at all', async () => {
    legacyAccount('ana');
    expect((await settleProfileDefaults('ana')).discoverable).toBe(true);
  });

  it('stay out of search when the owner had limited who can reach them', async () => {
    legacyAccount('quiet', { whoCanMessage: 'contacts' });
    legacyAccount('closed', { allowRequests: false });
    expect(await settleProfileDefaults('quiet')).toEqual({ discoverable: false, changed: true });
    expect(await settleProfileDefaults('closed')).toEqual({ discoverable: false, changed: true });
    expect(documents.get('publicProfiles/quiet')).toMatchObject({ discoverable: false });
  });

  it('never undo a choice already made, in either direction', async () => {
    legacyAccount('hidden');
    await updateProfile('hidden', { discoverable: false });
    expect(await settleProfileDefaults('hidden')).toEqual({ discoverable: false, changed: false });
    expect(documents.get('publicProfiles/hidden')).toMatchObject({ discoverable: false });

    legacyAccount('open', { whoCanMessage: 'contacts' });
    await updateProfile('open', { discoverable: true });
    expect(await settleProfileDefaults('open')).toEqual({ discoverable: true, changed: false });
  });

  it('can be filled in again without changing anything', async () => {
    legacyAccount('ana');
    await settleProfileDefaults('ana');
    const once = documents.get('publicProfiles/ana');
    expect(await settleProfileDefaults('ana')).toEqual({ discoverable: true, changed: false });
    expect(documents.get('publicProfiles/ana')).toEqual(once);
  });

  it('leave new profiles exactly as they were created', async () => {
    await createProfile('yuha', 'yuha@example.com', { username: 'yuha', displayName: 'Yuha', bio: '' });
    const created = documents.get('publicProfiles/yuha');
    expect(await settleProfileDefaults('yuha')).toEqual({ discoverable: true, changed: false });
    expect(documents.get('publicProfiles/yuha')).toEqual(created);
  });

  it('refuse to invent a profile that does not exist', async () => {
    await expect(settleProfileDefaults('nobody')).rejects.toMatchObject({ status: 404 });
    expect(documents.has('publicProfiles/nobody')).toBe(false);
  });

  it('read only the two privacy preferences that bear on being found', () => {
    expect(legacyDiscoverable(undefined)).toBe(true);
    expect(legacyDiscoverable(null)).toBe(true);
    expect(legacyDiscoverable({ whoCanMessage: 'everyone', allowRequests: true, showOnline: false })).toBe(true);
    expect(legacyDiscoverable({ whoCanMessage: 'contacts' })).toBe(false);
    expect(legacyDiscoverable({ allowRequests: false })).toBe(false);
  });
});

describe('profiles made now', () => {
  it('have every field a search or a privacy rule depends on', async () => {
    await createProfile('yuha', 'yuha@example.com', { username: 'yuha', displayName: 'Yuha', bio: '' });
    const profile = documents.get('publicProfiles/yuha');
    expect(typeof profile?.discoverable).toBe('boolean');
    expect(profile).toMatchObject({ username: 'yuha', displayName: 'Yuha', bio: '', avatarUrl: null, avatarMediaId: null });
    expect(Object.keys((documents.get('users/yuha')?.preferences ?? {}) as object).sort())
      .toEqual(['allowRequests', 'autoLoadImages', 'browserNotifications', 'enterToSend', 'inAppAlerts', 'messagePreviews',
        'readReceipts', 'showLastSeen', 'showOnline', 'showTyping', 'whoCanMessage']);
  });
});

describe('who can find a profile', () => {
  it('new people can be found until they choose otherwise, and read receipts start on', async () => {
    await createProfile('alice', 'alice@example.com', { username: 'alice', displayName: 'Alice', bio: '' });
    expect(documents.get('publicProfiles/alice')).toMatchObject({ discoverable: true });
    expect(documents.get('users/alice')).toMatchObject({ preferences: { readReceipts: true } });
  });

  it('can be switched off and back on without touching anything else', async () => {
    await createProfile('alice', 'alice@example.com', { username: 'alice', displayName: 'Alice', bio: 'hi' });
    await updateProfile('alice', { discoverable: false });
    expect(documents.get('publicProfiles/alice')).toMatchObject({ discoverable: false, username: 'alice', bio: 'hi' });
    await updateProfile('alice', { discoverable: true });
    expect(documents.get('publicProfiles/alice')).toMatchObject({ discoverable: true });
  });

  it('only accepts a true or false answer', () => {
    expect(updateProfileSchema.safeParse({ discoverable: 'yes' }).success).toBe(false);
    expect(updateProfileSchema.safeParse({ discoverable: false }).success).toBe(true);
  });
});
