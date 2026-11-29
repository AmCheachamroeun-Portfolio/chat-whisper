'use client';

import { doc, updateDoc } from 'firebase/firestore';
import { useSession } from '@/features/auth/session';
import { firebase } from '@/lib/firebase/client';
import { toastError } from '@/stores/toast';
import type { Preferences } from '@/types/models';

/** Applies at once through the local cache; works offline and syncs later. */
export function savePreference<K extends keyof Preferences>(key: K, value: Preferences[K]) {
  const uid = useSession.getState().uid;
  if (!uid) return;
  updateDoc(doc(firebase().db, 'users', uid), { [`preferences.${key}`]: value })
    .catch(() => toastError(null, "Couldn't save that setting."));
}
