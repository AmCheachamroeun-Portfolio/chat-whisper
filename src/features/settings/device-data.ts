'use client';

import { waitForPendingWrites } from 'firebase/firestore';
import { stopOutbox } from '@/features/chat/outbox';
import { destroyFirestoreCache, firebase } from '@/lib/firebase/client';
import { ClientError } from '@/services/api';

const FLUSH_MS = 8000;
/** These match public/sw.js. */
const APP_FILES = 'cw-static-';
const KEEP = ['/offline.html', '/offline.js', '/icon.svg', '/icons/icon-192.png'];

/**
 * Removes cached conversations from this device. Drafts, unsent messages and chosen
 * wallpapers live in a separate database and are left alone. Nothing on the server changes.
 * Throws before touching anything if recent changes haven't reached the server.
 */
export async function clearMessageCache() {
  const offline = () => new ClientError('Connect to the internet first, so recent changes aren’t lost.', 'network');
  if (!navigator.onLine) throw offline();
  let timer: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([
    waitForPendingWrites(firebase().db),
    new Promise<never>((_, reject) => { timer = setTimeout(() => reject(offline()), FLUSH_MS); }),
  ]).finally(() => clearTimeout(timer));
  await stopOutbox(false);
  // Fails while another tab has the cache open. Either way the page must reload next.
  await destroyFirestoreCache().catch(() => {
    throw new ClientError('Close ChatWhisper’s other tabs, reload, and try again.', 'cache_busy');
  });
}

/** Size of the files the installed app keeps so it can open quickly. 0 where there are none. */
export async function appFileBytes(): Promise<number> {
  if (typeof caches === 'undefined') return 0;
  let total = 0;
  for (const name of (await caches.keys()).filter((n) => n.startsWith(APP_FILES))) {
    const cache = await caches.open(name);
    for (const request of await cache.keys()) total += (await (await cache.match(request))?.blob())?.size ?? 0;
  }
  return total;
}

export async function clearAppFiles() {
  if (typeof caches === 'undefined') return;
  for (const name of await caches.keys()) {
    if (!name.startsWith(APP_FILES)) continue;
    const cache = await caches.open(name);
    // The offline notice stays, so it still works afterwards.
    await Promise.all((await cache.keys()).filter((k) => !KEEP.includes(new URL(k.url).pathname)).map((k) => cache.delete(k)));
  }
}
