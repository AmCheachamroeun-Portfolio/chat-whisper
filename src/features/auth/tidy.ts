'use client';

import { api } from '@/services/api';

const key = (uid: string) => `cw:tidy:1:${uid}`;

/** Asks the server, once per account and device, to finish moving old private records. */
export async function tidyAccount(uid: string) {
  try {
    if (localStorage.getItem(key(uid))) return;
    await api('/api/account/tidy', { method: 'POST' });
    localStorage.setItem(key(uid), '1');
  } catch {
    // Tried again the next time the app starts.
  }
}
