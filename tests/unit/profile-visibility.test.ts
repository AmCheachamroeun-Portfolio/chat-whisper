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
import { createProfile, updateProfile } from '@/server/services/profiles';

beforeEach(() => documents.clear());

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
