'use client';

import { ensureServiceWorker, supportsServiceWorker, tellWorkerUser } from '@/features/pwa/service-worker';
import { isAppleMobile, isStandalone } from '@/features/pwa/store';
import { isPushConfigured, vapidKey } from '@/lib/env/client';
import { firebaseApp } from '@/lib/firebase/client';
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
  // Saved Messages has nobody to tell.
  if (!isPushConfigured || conversationId.startsWith('s_')) return;
  void api('/api/push/notify', { body: { conversationId, messageId } }).catch(() => {});
}
