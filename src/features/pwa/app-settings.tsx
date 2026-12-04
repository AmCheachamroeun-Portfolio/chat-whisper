'use client';

import { useSyncExternalStore } from 'react';
import { Button } from '@/components/ui/button';
import { Group, SettingsPage } from '@/features/settings/settings-nav';
import { applyUpdate, supportsServiceWorker } from './service-worker';
import { install, isAppleMobile, isStandalone, usePwa } from './store';

const never = () => () => {};
type Device = 'unknown' | 'installed' | 'apple' | 'other' | 'unsupported';
const device = (): Device => (isStandalone() ? 'installed' : isAppleMobile() ? 'apple' : supportsServiceWorker() ? 'other' : 'unsupported');

export function AppSettings() {
  const { prompt, installed, waiting } = usePwa();
  const kind = useSyncExternalStore(never, device, (): Device => 'unknown');

  return (
    <SettingsPage title="Install & updates">
      <Group title="Install">
        <div className="py-4 text-[14px] text-muted">
          {installed || kind === 'installed' ? <p>ChatWhisper is installed on this device.</p>
            : prompt ? (
              <>
                <p>Install ChatWhisper to open it in its own window, from your home screen, dock or taskbar.</p>
                <Button size="sm" className="mt-3" onClick={() => void install()}>Install ChatWhisper</Button>
              </>
            ) : kind === 'apple' ? (
              <ol className="list-decimal space-y-1 pl-5">
                <li>Open ChatWhisper in Safari.</li>
                <li>Tap the Share button.</li>
                <li>Choose “Add to Home Screen”.</li>
              </ol>
            ) : kind === 'unsupported' ? <p>This browser can’t install web apps. ChatWhisper still works here as a website.</p>
            : kind === 'unknown' ? <p>Checking this browser…</p>
            : <p>If your browser can install this site, you’ll find “Install” in its address bar or main menu. In Safari on a Mac, choose File, then “Add to Dock”. Some browsers don’t offer installation.</p>}
        </div>
      </Group>
      <Group title="Updates">
        <div className="py-4 text-[14px] text-muted">
          {waiting ? (
            <>
              <p>A new version is ready. Updating reloads this window.</p>
              <Button size="sm" className="mt-3" onClick={applyUpdate}>Update and reload</Button>
            </>
          ) : <p>You’ll be told here, and in a small banner, when a new version is ready.</p>}
        </div>
      </Group>
      <p className="text-[13px] text-faint">Opening ChatWhisper without a connection shows an offline notice. A window that is already open keeps your saved conversations and queues what you send.</p>
    </SettingsPage>
  );
}
