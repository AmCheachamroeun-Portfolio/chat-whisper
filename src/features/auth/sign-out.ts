'use client';

import { signOut } from 'firebase/auth';
import Dexie from 'dexie';
import { stopOutbox } from '@/features/chat/outbox';
import { keepInvite } from '@/features/groups/pending-invite';
import { disablePush } from '@/features/notifications/push';
import { goOffline } from '@/features/presence/presence';
import { databaseName } from '@/lib/indexeddb/db';
import { auth, avoidSavedCache, destroyFirestoreCache } from '@/lib/firebase/client';

const OWNER_KEY = 'cw:cache-owner';

const storage = {
  get: () => { try { return localStorage.getItem(OWNER_KEY); } catch { return null; } },
  set: (value: string | null) => {
    try {
      if (value) localStorage.setItem(OWNER_KEY, value);
      else localStorage.removeItem(OWNER_KEY);
    } catch { /* storage unavailable: nothing persisted to isolate */ }
  },
};

/** Before reading anything, remove cached data left by a different account on this device. */
export async function claimCache(uid: string) {
  const previous = storage.get();
  if (previous && previous !== uid) {
    keepInvite(null);
    await Dexie.delete(databaseName(previous)).catch(() => {});
    const cleared = await destroyFirestoreCache().then(() => true, () => false);
    // The other account's pages are still on disk, so leave them untouched and unread.
    // The owner stays recorded, which makes the next visit try again.
    if (!cleared) return avoidSavedCache();
  }
  storage.set(uid);
}

let purging = false;

export async function purgeAndReload(to = '/sign-in') {
  if (purging) return;
  purging = true;
  const owner = storage.get();
  if (owner) await Dexie.delete(databaseName(owner)).catch(() => {});
  // Clearing fails while another tab holds the cache; that tab then clears it, and
  // claimCache() runs again before any other account can read.
  const cleared = await destroyFirestoreCache().then(() => true).catch(() => false);
  if (cleared) storage.set(null);
  window.location.assign(to);
}

export async function logOut(to = '/sign-in') {
  await goOffline().catch(() => {});
  // While still signed in, so the server can drop this browser. Never holds up signing out for long.
  await Promise.race([disablePush().catch(() => {}), new Promise((resolve) => setTimeout(resolve, 4000))]);
  await stopOutbox(true);
  keepInvite(null);
  purging = true; // the auth listener must not race this teardown
  await signOut(auth()).catch(() => {});
  purging = false;
  await purgeAndReload(to);
}
