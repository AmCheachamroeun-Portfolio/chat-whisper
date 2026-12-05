'use client';

import { ensureServiceWorker, supportsServiceWorker, tellWorkerUser } from '@/features/pwa/service-worker';
import { isAppleMobile, isStandalone } from '@/features/pwa/store';
import { isPushConfigured, vapidKey } from '@/lib/env/client';
import { auth, firebaseApp } from '@/lib/firebase/client';
import { api, ClientError } from '@/services/api';

/**
 * Push notifications for this one browser. Nothing here asks for permission until
 * someone turns the setting on.
 */
const KEY = 'cw:push';
const REGISTER_TIMEOUT_MS = 20_000;
/** How often an unchanged registration is confirmed with the server, to spare writes. */
const CONFIRM_EVERY_MS = 24 * 3_600_000;
interface Stored { uid: string; fid: string; confirmedAt: number }

function stored(): Stored | null {
  try {
    const value = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<Stored> | null;
    return typeof value?.uid === 'string' && typeof value.fid === 'string'
      ? { uid: value.uid, fid: value.fid, confirmedAt: Number(value.confirmedAt) || 0 }
      : null;
  } catch {
    return null;
  }
}

function remember(value: Stored | null) {
  try {
    if (value) localStorage.setItem(KEY, JSON.stringify(value));
    else localStorage.removeItem(KEY);
  } catch { /* without storage the setting simply reads as off next time */ }
}

export type PushSupport = 'unconfigured' | 'unsupported' | 'needs-install' | 'blocked' | 'available';

export function pushSupport(): PushSupport {
  if (!isPushConfigured) return 'unconfigured';
  // iPhone and iPad deliver web push only to apps added to the home screen.
  if (isAppleMobile() && !isStandalone()) return 'needs-install';
  if (!supportsServiceWorker() || typeof Notification === 'undefined' || !('PushManager' in window)) return 'unsupported';
  return Notification.permission === 'denied' ? 'blocked' : 'available';
}

export const pushEnabledHere = (uid: string) =>
  typeof Notification !== 'undefined' && Notification.permission === 'granted' && stored()?.uid === uid;

async function messaging() {
  const sdk = await import('firebase/messaging');
  if (!(await sdk.isSupported())) throw new ClientError('This browser doesn’t support push notifications.', 'push_unsupported');
  return { sdk, instance: sdk.getMessaging(firebaseApp()) };
}

async function save(uid: string, fid: string) {
  const previous = stored();
  if (previous?.uid === uid && previous.fid === fid && Date.now() - previous.confirmedAt < CONFIRM_EVERY_MS) return;
  await api('/api/push/devices', { body: { fid } });
  remember({ uid, fid, confirmedAt: Date.now() });
  if (previous?.uid === uid && previous.fid !== fid) {
    await api('/api/push/devices', { method: 'DELETE', body: { fid: previous.fid } }).catch(() => {});
  }
}

async function connect(uid: string) {
  const registration = await ensureServiceWorker();
  await navigator.serviceWorker.ready;
  const { sdk, instance } = await messaging();
  const fid = await new Promise<string>((resolve, reject) => {
    let waiting = true;
    const timer = setTimeout(() => reject(new ClientError('The push service didn’t answer. Try again.', 'push_timeout')), REGISTER_TIMEOUT_MS);
    // This stays subscribed, so a replaced identifier is saved too.
    sdk.onRegistered(instance, (id) => {
      if (waiting) { waiting = false; clearTimeout(timer); resolve(id); return; }
      const current = stored();
      if (current?.uid === uid && current.fid !== id) void save(uid, id).catch(() => {});
    });
    sdk.register(instance, { vapidKey, serviceWorkerRegistration: registration })
      .catch((error: unknown) => { clearTimeout(timer); reject(error); });
  });
  await save(uid, fid);
  await tellWorkerUser(uid);
}

/** Call from a click: the permission question has to follow directly from it. */
export async function enablePush(uid: string) {
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') throw new ClientError('Notifications weren’t allowed in this browser.', 'permission_denied');
  try {
    await connect(uid);
  } catch (error) {
    if (error instanceof ClientError) throw error;
    throw new ClientError('Push couldn’t be turned on in this browser.', 'push_failed');
  }
}

/** Stops delivery to this browser. Works without a signed-in account. */
export async function forgetPushHere() {
  if (!stored()) return;
  remember(null);
  await tellWorkerUser(null);
  const { sdk, instance } = await messaging();
  await sdk.unregister(instance);
}

export async function disablePush() {
  const current = stored();
  if (!current) return;
  // If the server can't be told now, unregistering below makes it drop the device on its next attempt.
  await api('/api/push/devices', { method: 'DELETE', body: { fid: current.fid } }).catch(() => {});
  await forgetPushHere();
}

/** On start: keeps an existing registration current, or drops it if permission was withdrawn. */
export async function refreshPush(uid: string) {
  if (supportsServiceWorker()) await tellWorkerUser(uid);
  const current = stored();
  if (!isPushConfigured || !current) return;
  if (current.uid !== uid) return forgetPushHere();
  if (pushSupport() !== 'available' || Notification.permission !== 'granted') return disablePush();
  await connect(uid);
}

/** After a message is stored, asks the server to notify the others. A failure never affects sending. */
export function announceMessage(conversationId: string, messageId: string) {
  const uid = auth().currentUser?.uid;
  // Saved Messages has nobody to tell.
  if (!isPushConfigured || !uid || conversationId.startsWith('s_')) return;
  const item: Announcement = { uid, conversationId, messageId, at: Date.now() };
  // Written down first, so closing the app mid-request doesn't lose it.
  writeQueue([...readQueue().filter((a) => a.messageId !== messageId), item]);
  void deliver(item);
}

/*
 * Announcements the server has not yet confirmed. Delivery is still best effort:
 * the server only accepts a message for a few minutes after it was written, so
 * anything older is dropped, and nothing runs while the app is closed.
 */
const QUEUE_KEY = 'cw:announce';
const QUEUE_LIMIT = 20;
/** Slightly inside the server's own five-minute limit. */
const ANNOUNCE_FOR_MS = 4.5 * 60_000;
const RETRY_AFTER_MS = 20_000;
interface Announcement { uid: string; conversationId: string; messageId: string; at: number }

function readQueue(): Announcement[] {
  try {
    const value = JSON.parse(localStorage.getItem(QUEUE_KEY) ?? '[]') as unknown;
    if (!Array.isArray(value)) return [];
    return (value as Announcement[]).filter((a) => typeof a?.uid === 'string' && typeof a.conversationId === 'string'
      && typeof a.messageId === 'string' && Date.now() - a.at < ANNOUNCE_FOR_MS);
  } catch {
    return [];
  }
}

function writeQueue(items: Announcement[]) {
  try {
    if (items.length) localStorage.setItem(QUEUE_KEY, JSON.stringify(items.slice(-QUEUE_LIMIT)));
    else localStorage.removeItem(QUEUE_KEY);
  } catch { /* without storage there is one attempt */ }
}

const delivering = new Set<string>();
let retryTimer: ReturnType<typeof setTimeout> | undefined;

async function deliver({ uid, conversationId, messageId }: Announcement) {
  if (delivering.has(messageId) || auth().currentUser?.uid !== uid) return;
  delivering.add(messageId);
  try {
    await api('/api/push/notify', { body: { conversationId, messageId }, keepalive: true });
    writeQueue(readQueue().filter((a) => a.messageId !== messageId));
  } catch (error) {
    const code = error instanceof ClientError ? error.code : '';
    // Anything else is a refusal that asking again would not change.
    if (['network', 'push_retry', 'rate_limited', 'internal'].includes(code)) {
      clearTimeout(retryTimer);
      retryTimer = setTimeout(flushAnnouncements, RETRY_AFTER_MS);
    } else {
      writeQueue(readQueue().filter((a) => a.messageId !== messageId));
    }
  } finally {
    delivering.delete(messageId);
  }
}

/** Retries whatever is still waiting for the signed-in account. */
export function flushAnnouncements() {
  if (!isPushConfigured || !navigator.onLine) return;
  const items = readQueue();
  writeQueue(items);
  items.forEach((item) => void deliver(item));
}
