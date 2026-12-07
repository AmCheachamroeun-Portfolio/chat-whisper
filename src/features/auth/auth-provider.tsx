'use client';

import { onIdTokenChanged } from 'firebase/auth';
import { doc, onSnapshot } from 'firebase/firestore';
import { useEffect } from 'react';
import { stopOutbox } from '@/features/chat/outbox';
import { forgetPushHere } from '@/features/notifications/push';
import { api } from '@/services/api';
import { toProfile } from '@/features/profile/profiles';
import { DEFAULT_PREFERENCES } from '@/lib/constants';
import { isFirebaseConfigured } from '@/lib/env/client';
import { auth, firebase } from '@/lib/firebase/client';
import { reportListenerFailure } from '@/lib/firebase/listener-errors';
import { claimCache, purgeAndReload } from './sign-out';
import { useSession } from './session';

/** Tracks the Firebase session and the user's own profile documents. */
export function AuthProvider({ children }: { children: React.ReactNode }) {
  useEffect(() => {
    if (!isFirebaseConfigured) return;
    let stopDocs: Array<() => void> = [];
    let watching: string | null = null;
    let backfilling = false;
    const stop = () => { stopDocs.forEach((u) => u()); stopDocs = []; watching = null; };

    const unsubscribe = onIdTokenChanged(auth(), async (user) => {
      if (!user) {
        const had = useSession.getState().uid;
        stop();
        // Signed out elsewhere (another tab, revoked session): remove cached private data.
        if (had) {
          await Promise.race([forgetPushHere().catch(() => {}), new Promise((resolve) => setTimeout(resolve, 3000))]);
          await stopOutbox(true);
          await purgeAndReload();
          return;
        }
        useSession.setState({ status: 'signed-out', uid: null, email: null, profile: null });
        return;
      }
      if (!user.emailVerified) {
        stop();
        useSession.setState({ status: 'unverified', uid: user.uid, email: user.email, profile: null });
        return;
      }
      if (watching === user.uid) return;
      await claimCache(user.uid);
      stop();
      watching = user.uid;
      // Moving between route groups remounts this provider; keep a ready session on screen.
      const same = useSession.getState().uid === user.uid && useSession.getState().status === 'ready';
      useSession.setState(same
        ? { email: user.email }
        : { status: 'loading', uid: user.uid, email: user.email, profile: null, preferencesLoaded: false, closing: false });
      const { db } = firebase();
      stopDocs = [
        onSnapshot(
          doc(db, 'publicProfiles', user.uid),
          { includeMetadataChanges: true },
          (snapshot) => {
            if (useSession.getState().closing) return;
            if (snapshot.exists()) {
              const profile = toProfile(user.uid, snapshot.data());
              useSession.setState({ status: 'ready', profile });
              // Profiles made before the search setting existed get it once. The server decides
              // the value and only fills a missing one, so a choice made elsewhere is never undone.
              if (profile.discoverable === undefined && !snapshot.metadata.fromCache && !backfilling) {
                backfilling = true;
                api('/api/profile/defaults', { method: 'POST' }).catch(() => { backfilling = false; });
              }
            }
            // A cache miss is not proof the profile does not exist.
            else if (!snapshot.metadata.fromCache) useSession.setState({ status: 'onboarding', profile: null });
          },
          (error) => { reportListenerFailure('your profile', error); },
        ),
        onSnapshot(
          doc(db, 'users', user.uid),
          (snapshot) => {
            if (!snapshot.exists()) return;
            useSession.setState({ preferences: { ...DEFAULT_PREFERENCES, ...snapshot.data().preferences }, preferencesLoaded: true });
          },
          (error) => { reportListenerFailure('your settings', error); },
        ),
      ];
    });
    return () => { unsubscribe(); stop(); };
  }, []);

  return children;
}
