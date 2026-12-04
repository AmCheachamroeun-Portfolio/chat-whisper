'use client';

import Link from 'next/link';
import { useState, useSyncExternalStore } from 'react';
import { Switch } from '@/components/ui/field';
import { useUid } from '@/features/auth/session';
import { toastError } from '@/stores/toast';
import { disablePush, enablePush, pushEnabledHere, pushSupport, type PushSupport } from './push';

const WHY: Record<PushSupport, string> = {
  available: 'Delivered even when ChatWhisper is closed, if your browser and system allow it.',
  'needs-install': 'On iPhone and iPad, first add ChatWhisper to your home screen and open it from there (iOS 16.4 or later).',
  unconfigured: 'Not set up for this deployment of ChatWhisper.',
  unsupported: 'This browser doesn’t support push notifications.',
  blocked: 'Blocked by your browser. Allow notifications for this site in browser settings.',
};

// Browsers don't announce these changes, so they are read again on each render.
const never = () => () => {};

/** Notifications that arrive even when ChatWhisper is closed. Off until switched on, per device. */
export function PushSetting() {
  const uid = useUid();
  const [busy, setBusy] = useState(false);
  // Unknown while rendering on the server.
  const support = useSyncExternalStore<PushSupport | null>(never, pushSupport, () => null);
  const on = useSyncExternalStore(never, () => pushEnabledHere(uid), () => false);

  return (
    <>
      <Switch label="Push notifications on this device" disabled={busy || support !== 'available'}
        checked={support === 'available' && on}
        description={support ? WHY[support] : 'Checking this browser…'}
        onChange={async (on) => {
          setBusy(true);
          try { await (on ? enablePush(uid) : disablePush()); }
          catch (e) { toastError(e, "Couldn't change push notifications."); }
          finally { setBusy(false); }
        }} />
      {support === 'needs-install' && <p className="pb-3 text-[13.5px]"><Link href="/settings/app" className="font-medium text-accent-text">How to install</Link></p>}
    </>
  );
}
