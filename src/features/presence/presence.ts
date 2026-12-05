'use client';

import { onDisconnect, onValue, push, ref, remove, serverTimestamp, set, update } from 'firebase/database';
import { useEffect, useState } from 'react';
import { create } from 'zustand';
import { firebase } from '@/lib/firebase/client';
import { api } from '@/services/api';

let teardown: (() => Promise<void>) | null = null;
/** The latest choice, so tearing down an older connection never re-publishes a hidden time. */
let shareLastSeen = false;

/**
 * One connection node per tab, removed by the server on disconnect, so a person
 * is online while any tab or device remains. Writes only on connect and settings changes.
 */
export function startPresence(uid: string, showOnline: boolean, showLastSeen: boolean) {
  shareLastSeen = showLastSeen;
  const { rtdb } = firebase();
  const connection = push(ref(rtdb, `status/${uid}/connections`));
  const lastSeen = ref(rtdb, `status/${uid}/lastSeen`);
  // update(), not set(), so the separately written typing choice is left alone.
  void update(ref(rtdb, `prefs/${uid}`), { showOnline, showLastSeen }).catch(() => {});
  if (!showLastSeen) void remove(lastSeen).catch(() => {});

  const stop = onValue(ref(rtdb, '.info/connected'), async (snapshot) => {
    if (snapshot.val() !== true) return;
    try {
      await onDisconnect(connection).remove();
      if (showLastSeen) await onDisconnect(lastSeen).set(serverTimestamp());
      else await onDisconnect(lastSeen).cancel();
      if (showOnline) await set(connection, true);
    } catch { /* retried on the next reconnect */ }
  });

  teardown = async () => {
    stop();
    await onDisconnect(connection).cancel();
    await remove(connection);
    if (shareLastSeen) await set(lastSeen, serverTimestamp());
  };
  return () => { const run = teardown; teardown = null; void run?.().catch(() => {}); };
}

/** Copied to the Realtime Database so its rules can refuse typing signals while this is off. */
export function publishTypingChoice(uid: string, showTyping: boolean) {
  void set(ref(firebase().rtdb, `prefs/${uid}/showTyping`), showTyping).catch(() => {});
}

export async function goOffline() {
  const run = teardown;
  teardown = null;
  // Never let an offline device block sign-out.
  if (run) await Promise.race([run(), new Promise((r) => setTimeout(r, 1500))]);
}

let repairing: Promise<unknown> | null = null;
/** Rebuilds the server-side membership mirror, at most once per page load. */
export function repairAccess() {
  repairing ??= api('/api/presence/sync', { method: 'POST' }).catch(() => {});
  return repairing;
}

export interface Presence { online: boolean; lastSeen: number | null }

const usePresenceStore = create<Record<string, Presence>>(() => ({}));
const subscriptions = new Map<string, { count: number; stop: () => void }>();

function subscribe(uid: string) {
  const existing = subscriptions.get(uid);
  if (existing) existing.count += 1;
  else {
    const { rtdb } = firebase();
    let stops: Array<() => void> = [];
    let retried = false;
    let closed = false;
    const patch = (p: Partial<Presence>) =>
      usePresenceStore.setState((s) => ({ [uid]: { ...(s[uid] ?? { online: false, lastSeen: null }), ...p } }));
    const listen = () => {
      stops.forEach((s) => s());
      const denied = () => {
        if (retried || closed) return;
        retried = true;
        void repairAccess().then(() => { if (!closed) listen(); });
      };
      stops = [
        onValue(ref(rtdb, `status/${uid}/connections`), (s) => patch({ online: s.exists() }), () => { patch({ online: false }); denied(); }),
        onValue(ref(rtdb, `status/${uid}/lastSeen`), (s) => patch({ lastSeen: s.val() }), () => patch({ lastSeen: null })),
      ];
    };
    listen();
    subscriptions.set(uid, { count: 1, stop: () => { closed = true; stops.forEach((s) => s()); } });
  }
  return () => {
    const entry = subscriptions.get(uid);
    if (entry && --entry.count === 0) { entry.stop(); subscriptions.delete(uid); }
  };
}

/** Listeners are shared and reference counted. Privacy settings are enforced by database rules. */
export function usePresence(uid: string | null | undefined): Presence | undefined {
  useEffect(() => (uid ? subscribe(uid) : undefined), [uid]);
  return usePresenceStore((s) => (uid ? s[uid] : undefined));
}

export function useConnected() {
  const [online, setOnline] = useState(true);
  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    update();
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => { window.removeEventListener('online', update); window.removeEventListener('offline', update); };
  }, []);
  return online;
}
