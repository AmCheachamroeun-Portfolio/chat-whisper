'use client';

import { create } from 'zustand';
import { DEFAULT_PREFERENCES } from '@/lib/constants';
import type { Preferences, PublicProfile } from '@/types/models';

export type SessionStatus = 'loading' | 'signed-out' | 'unverified' | 'onboarding' | 'ready';

export interface SessionState {
  status: SessionStatus;
  uid: string | null;
  email: string | null;
  profile: PublicProfile | null;
  preferences: Preferences;
  /** True once the saved preferences have arrived; presence waits for this. */
  preferencesLoaded: boolean;
  /** Set while the account is being deleted, so vanishing data does not trigger onboarding. */
  closing: boolean;
}

export const useSession = create<SessionState>(() => ({
  status: 'loading',
  uid: null,
  email: null,
  profile: null,
  preferences: { ...DEFAULT_PREFERENCES },
  preferencesLoaded: false,
  closing: false,
}));

/** For components rendered only inside the authenticated shell. */
export const useUid = () => useSession((s) => s.uid!);
