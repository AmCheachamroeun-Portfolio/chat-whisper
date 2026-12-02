'use client';

import { useSyncExternalStore } from 'react';
import {
  APPEARANCE_KEY, DEFAULT_APPEARANCE, isLowPowerDevice, parseAppearance, type Appearance,
} from '@/lib/theme';

const listeners = new Set<() => void>();
let current: Appearance | null = null;

function read(): Appearance {
  if (current) return current;
  try { current = parseAppearance(localStorage.getItem(APPEARANCE_KEY)); }
  catch { current = DEFAULT_APPEARANCE; }
  return current;
}

function apply(value: Appearance) {
  const root = document.documentElement;
  root.dataset.wallpaper = value.wallpaper;
  root.dataset.text = value.textSize;
  const reduced = value.transparency === 'reduced' || isLowPowerDevice(navigator as Navigator & { deviceMemory?: number });
  root.dataset.transparency = reduced ? 'reduced' : 'auto';
}

export function setAppearance(patch: Partial<Appearance>) {
  current = { ...read(), ...patch };
  try { localStorage.setItem(APPEARANCE_KEY, JSON.stringify(current)); } catch { /* applies for this visit only */ }
  apply(current);
  listeners.forEach((listener) => listener());
}

export function useAppearance() {
  const value = useSyncExternalStore(
    (listener) => { listeners.add(listener); return () => void listeners.delete(listener); },
    read,
    () => DEFAULT_APPEARANCE,
  );
  return [value, setAppearance] as const;
}
