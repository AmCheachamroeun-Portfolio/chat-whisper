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

export function useTheme() {
  const theme = useSyncExternalStore<Theme>(
    (l) => { listeners.add(l); return () => listeners.delete(l); },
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
