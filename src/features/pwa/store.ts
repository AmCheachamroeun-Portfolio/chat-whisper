'use client';

import { create } from 'zustand';

/** Chrome and Edge hand over their install prompt through this event. */
export interface InstallPrompt extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export const usePwa = create<{ prompt: InstallPrompt | null; installed: boolean; waiting: ServiceWorker | null; dismissed: boolean }>(() => ({
  prompt: null, installed: false, waiting: null, dismissed: false,
}));

export const isStandalone = () => typeof window !== 'undefined'
  && (window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true);

/** iPadOS reports itself as a Mac, so touch support tells them apart. */
export const isAppleMobile = () => typeof navigator !== 'undefined'
  && (/iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.userAgent.includes('Macintosh') && navigator.maxTouchPoints > 1));

export async function install() {
  const { prompt } = usePwa.getState();
  if (!prompt) return;
  usePwa.setState({ prompt: null }); // a prompt can be used once
  await prompt.prompt();
  if ((await prompt.userChoice).outcome === 'accepted') usePwa.setState({ installed: true });
}
