'use client';

import { waitForPendingWrites } from 'firebase/firestore';
import { firebase } from '@/lib/firebase/client';
import { api } from '@/services/api';

const key = (uid: string) => `cw:receipts-cleared:${uid}`;

/**
 * Turning read receipts off also withdraws the marks already shared. Runs once per
 * device each time they are off, and tries again on a later start if it fails.
 */
export async function applyReceiptChoice(uid: string, shares: boolean): Promise<void> {
  try {
    if (shares) { localStorage.removeItem(key(uid)); return; }
    if (localStorage.getItem(key(uid))) return;
    // The server acts on the saved preference, so wait for it to arrive there.
    await waitForPendingWrites(firebase().db);
    const result = await api<{ shared: boolean }>('/api/account/receipts', { method: 'POST' });
    if (!result.shared) localStorage.setItem(key(uid), '1');
  } catch { /* tried again next time */ }
}
