'use client';

import { useEffect, useRef } from 'react';
import { useSession } from '@/features/auth/session';
import { displayNameOf, loadProfile } from '@/features/profile/profiles';
import { toast } from '@/stores/toast';
import { newIncoming } from './relation';
import { useRequests } from './store';

/** Tells someone using the app, as it happens, that a contact request has just arrived. */
export function useRequestAlerts() {
  const incoming = useRequests((s) => s.incoming);
  const loaded = useRequests((s) => s.loaded);
  const alertsOn = useSession((s) => s.preferences.inAppAlerts);
  const known = useRef(new Set<string>());
  const primed = useRef(false);

  useEffect(() => {
    if (!loaded) return;
    const fresh = newIncoming(known.current, incoming);
    // The first full list is what was already waiting; only later arrivals are news.
    if (!primed.current) { primed.current = true; return; }
    if (!alertsOn) return;
    for (const from of fresh) {
      void loadProfile(from).then((profile) => toast(`${displayNameOf(profile)} sent you a contact request`, `/contacts/${from}`));
    }
  }, [incoming, loaded, alertsOn]);
}
