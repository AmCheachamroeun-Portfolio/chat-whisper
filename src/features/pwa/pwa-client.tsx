'use client';

import { useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { applyUpdate, ensureServiceWorker, supportsServiceWorker } from './service-worker';
import { usePwa, type InstallPrompt } from './store';

/** Installation and updates, for the whole site. Holds no account data. */
export function PwaClient() {
  const offer = usePwa((s) => !!s.waiting && !s.dismissed);

  useEffect(() => {
    const offered = (event: Event) => {
      // Offered from Settings instead of interrupting.
      event.preventDefault();
      usePwa.setState({ prompt: event as InstallPrompt });
    };
    const installed = () => usePwa.setState({ installed: true, prompt: null });
    window.addEventListener('beforeinstallprompt', offered);
    window.addEventListener('appinstalled', installed);
    if (process.env.NODE_ENV === 'production' && supportsServiceWorker()) void ensureServiceWorker().catch(() => {});
    return () => { window.removeEventListener('beforeinstallprompt', offered); window.removeEventListener('appinstalled', installed); };
  }, []);

  if (!offer) return null;
  return (
    <div role="status" className="glass-strong animate-rise fixed inset-x-3 bottom-[calc(env(safe-area-inset-bottom)+5rem)] z-40 mx-auto flex max-w-sm items-center gap-2 rounded-[20px] py-2.5 pr-2.5 pl-4 md:bottom-4">
      <p className="min-w-0 flex-1 text-[13.5px] font-medium">A new version of ChatWhisper is ready.</p>
      <Button variant="ghost" size="sm" onClick={() => usePwa.setState({ dismissed: true })}>Later</Button>
      <Button size="sm" onClick={applyUpdate}>Update</Button>
    </div>
  );
}
