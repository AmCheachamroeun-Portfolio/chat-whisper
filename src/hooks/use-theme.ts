'use client';

import { useEffect, useSyncExternalStore } from 'react';
import { THEME_KEY, type Theme } from '@/lib/theme';

const listeners = new Set<() => void>();
let memory: Theme | null = null;

const read = (): Theme => {
  if (memory) return memory;
  try { return (localStorage.getItem(THEME_KEY) as Theme | null) ?? 'system'; } catch { return 'system'; }
};

function apply(theme: Theme) {
  const dark = theme === 'dark' || (theme === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.classList.toggle('dark', dark);
}

export function setTheme(theme: Theme) {
  memory = theme;
  try { localStorage.setItem(THEME_KEY, theme); } catch { /* applies for this visit only */ }
  apply(theme);
  listeners.forEach((l) => l());
}

export const readTheme = (): Theme => read();

/** Told after every change. Returns how to stop listening. */
export function onThemeChange(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

export function useTheme() {
  const theme = useSyncExternalStore<Theme>(
    onThemeChange,
    read,
    () => 'system',
  );
  useEffect(() => {
    const media = matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => apply(read());
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, []);
  return [theme, setTheme] as const;
}
