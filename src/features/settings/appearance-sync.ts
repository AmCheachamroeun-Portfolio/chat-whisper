'use client';

import { doc, onSnapshot, serverTimestamp, setDoc } from 'firebase/firestore';
import { create } from 'zustand';
import { onAppearanceChange, readAppearance, setAppearance } from '@/hooks/use-appearance';
import { onThemeChange, readTheme, setTheme } from '@/hooks/use-theme';
import { firebase } from '@/lib/firebase/client';
import { parseAppearance, type Theme } from '@/lib/theme';

/**
 * Optional: copies look-and-feel choices between one person's own devices through a
 * single private document. Off unless switched on, per device. Pictures chosen as
 * wallpapers are never included.
 */
const KEY = 'cw:appearance-sync';
const WRITE_AFTER_MS = 1500;

const readOwner = () => { try { return localStorage.getItem(KEY); } catch { return null; } };

/** The account this device is syncing for, if any. */
export const useAppearanceSync = create<{ owner: string | null }>(() => ({
  owner: typeof window === 'undefined' ? null : readOwner(),
}));

export function setAppearanceSync(uid: string | null) {
  try {
    if (uid) localStorage.setItem(KEY, uid);
    else localStorage.removeItem(KEY);
  } catch { /* lasts for this visit only */ }
  useAppearanceSync.setState({ owner: uid });
}

/** Everything is spelled out, so returning to a default is copied across too. */
function mine() {
  const appearance = readAppearance();
  return {
    theme: readTheme(),
    wallpaper: appearance.wallpaper,
    textSize: appearance.textSize,
    transparency: appearance.transparency,
    motion: appearance.motion ?? 'auto',
    density: appearance.density ?? 'comfortable',
  };
}

function adopt(data: Record<string, unknown>) {
  const theme: Theme = data.theme === 'light' || data.theme === 'dark' ? data.theme : 'system';
  const parsed = parseAppearance(JSON.stringify(data));
  if (theme !== readTheme()) setTheme(theme);
  setAppearance({ ...parsed, motion: parsed.motion, density: parsed.density });
}

export function startAppearanceSync(uid: string): () => void {
  const ref = doc(firebase().db, 'users', uid, 'settings', 'appearance');
  let known = '';
  let ready = false;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const write = () => {
    timer = undefined;
    const value = mine();
    const text = JSON.stringify(value);
    if (text === known) return;
    known = text;
    // Offline, Firestore holds this and delivers it later. The wrapper also catches
    // the database having been closed by signing out.
    void (async () => setDoc(ref, { ...value, updatedAt: serverTimestamp() }))().catch(() => { known = ''; });
  };
  const changed = () => {
    if (!ready) return;
    clearTimeout(timer);
    timer = setTimeout(write, WRITE_AFTER_MS);
  };

  const unsubscribe = onSnapshot(
    ref,
    (snapshot) => {
      if (snapshot.metadata.hasPendingWrites || timer) return;
      if (snapshot.exists()) {
        ready = false; // applying what arrived is not a change of ours
        adopt(snapshot.data());
        known = JSON.stringify(mine());
        ready = true;
      } else if (!snapshot.metadata.fromCache) {
        // Nothing saved yet: this device provides the starting point.
        ready = true;
        write();
      }
    },
    () => {},
  );
  const stopAppearance = onAppearanceChange(changed);
  const stopTheme = onThemeChange(changed);
  return () => { unsubscribe(); stopAppearance(); stopTheme(); if (timer) { clearTimeout(timer); write(); } };
}
