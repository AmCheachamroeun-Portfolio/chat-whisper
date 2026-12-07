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

/**
 * Search visibility for a profile made before the "Appear in search" setting existed.
 * Back then everyone could be found by username, so that stays the default, except for
 * people who had already limited who can reach them: they are kept out of search.
 */
export function legacyDiscoverable(preferences: unknown): boolean {
  const p = (preferences ?? {}) as { whoCanMessage?: unknown; allowRequests?: unknown };
  return p.whoCanMessage !== 'contacts' && p.allowRequests !== false;
}

/**
 * Gives an older profile the fields newer ones are created with. Only a missing value is
 * filled in; a choice already made, including `discoverable: false`, is never touched.
 * Safe to repeat: the sign-in check and the owner's migration script both use it.
 */
export async function settleProfileDefaults(uid: string): Promise<{ discoverable: boolean; changed: boolean }> {
  const profileRef = col('publicProfiles').doc(uid);
  return adminDb().runTransaction(async (tx) => {
    const [profile, account] = await tx.getAll(profileRef, col('users').doc(uid));
    if (!profile!.exists) throw notFound('Profile not found.');
    const current: unknown = profile!.data()?.discoverable;
    if (typeof current === 'boolean') return { discoverable: current, changed: false };
    const discoverable = legacyDiscoverable(account!.data()?.preferences);
    tx.update(profileRef, { discoverable });
    return { discoverable, changed: true };
  });
}

export async function updateProfile(uid: string, input: z.output<typeof updateProfileSchema>) {
  const profileRef = col('publicProfiles').doc(uid);
  const { avatarMediaId, username, bio, bioVisibility, ...rest } = input;
  const patch: Record<string, unknown> = { ...rest };
  const detailsRef = col('profileDetails').doc(uid);
  if (avatarMediaId !== undefined) {
    patch.avatarMediaId = avatarMediaId;
    patch.avatarUrl = avatarMediaId ? await avatarUrlFor(uid, avatarMediaId, 'avatar') : null;
  }
  const previousAvatar = await adminDb().runTransaction(async (tx) => {
    const current = (await tx.get(profileRef)).data();
    if (!current) throw notFound('Profile not found.');
    const renaming = !!username && username !== current.username;
    const moving = bio !== undefined || bioVisibility !== undefined;
    // All reads come before the first write.
    const claimed = renaming && (await tx.get(col('usernames').doc(username!))).exists;
    const hidden = moving && bio === undefined && current.bioVisibility === 'contacts'
      ? ((await tx.get(detailsRef)).data()?.bio as string | undefined) ?? ''
      : null;
    if (claimed) throw taken();

    if (renaming) {
      tx.create(col('usernames').doc(username!), { uid });
      tx.delete(col('usernames').doc(current.username));
      patch.username = username;
    }
    // A bio limited to contacts is moved out of the public record altogether, so the
    // database rules, not the interface, decide who can read it.
    if (moving) {
      const visibility = bioVisibility ?? current.bioVisibility ?? 'everyone';
      const text = bio ?? hidden ?? (current.bio as string | undefined) ?? '';
      patch.bioVisibility = visibility;
      patch.bio = visibility === 'contacts' ? '' : text;
      if (visibility === 'contacts') tx.set(detailsRef, { bio: text });
      else tx.delete(detailsRef);
    }
    if (Object.keys(patch).length) tx.update(profileRef, patch);
    return current.avatarMediaId as string | null;
  });
  if (avatarMediaId !== undefined && previousAvatar && previousAvatar !== avatarMediaId) {
    await releaseMedia(previousAvatar);
  }
}
