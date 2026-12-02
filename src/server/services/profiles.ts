import 'server-only';
import { FieldValue } from 'firebase-admin/firestore';
import type { z } from 'zod';
import { DEFAULT_PREFERENCES } from '@/lib/constants';
import type { createProfileSchema, updateProfileSchema } from '@/lib/validation/schemas';
import { ApiError, notFound } from '../errors';
import { adminDb } from '../firebase-admin';
import { avatarUrlFor, releaseMedia } from './media';

const col = (name: string) => adminDb().collection(name);
const taken = () => new ApiError(409, 'That username is taken.', 'username_taken');

export async function isUsernameAvailable(uid: string, username: string) {
  const claim = (await col('usernames').doc(username).get()).data();
  return !claim || claim.uid === uid;
}

/** The usernames/{name} document is the uniqueness lock, claimed in a transaction. */
export async function createProfile(uid: string, email: string, input: z.output<typeof createProfileSchema>) {
  const nameRef = col('usernames').doc(input.username);
  const profileRef = col('publicProfiles').doc(uid);
  await adminDb().runTransaction(async (tx) => {
    const [name, profile] = await tx.getAll(nameRef, profileRef);
    if (profile!.exists) return; // idempotent retry
    if (name!.exists) throw taken();
    tx.create(nameRef, { uid });
    tx.create(profileRef, {
      username: input.username,
      displayName: input.displayName,
      bio: input.bio,
      avatarUrl: null,
      avatarMediaId: null,
      // People can find you by username unless you turn this off in Settings.
      discoverable: true,
      createdAt: FieldValue.serverTimestamp(),
    });
    // Email lives only in the private document.
    tx.set(col('users').doc(uid), {
      email,
      preferences: { ...DEFAULT_PREFERENCES },
      createdAt: FieldValue.serverTimestamp(),
    });
  });
}

export async function updateProfile(uid: string, input: z.output<typeof updateProfileSchema>) {
  const profileRef = col('publicProfiles').doc(uid);
  const { avatarMediaId, username, ...rest } = input;
  const patch: Record<string, unknown> = { ...rest };
  if (avatarMediaId !== undefined) {
    patch.avatarMediaId = avatarMediaId;
    patch.avatarUrl = avatarMediaId ? await avatarUrlFor(uid, avatarMediaId, 'avatar') : null;
  }
  const previousAvatar = await adminDb().runTransaction(async (tx) => {
    const current = (await tx.get(profileRef)).data();
    if (!current) throw notFound('Profile not found.');
    if (username && username !== current.username) {
      const nameRef = col('usernames').doc(username);
      if ((await tx.get(nameRef)).exists) throw taken();
      tx.create(nameRef, { uid });
      tx.delete(col('usernames').doc(current.username));
      patch.username = username;
    }
    if (Object.keys(patch).length) tx.update(profileRef, patch);
    return current.avatarMediaId as string | null;
  });
  if (avatarMediaId !== undefined && previousAvatar && previousAvatar !== avatarMediaId) {
    await releaseMedia(previousAvatar);
  }
}
