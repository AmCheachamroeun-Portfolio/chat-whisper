'use client';

import { collection, doc, endAt, getDoc, getDocs, limit, orderBy, query, startAt, where, type DocumentData } from 'firebase/firestore';
import { useEffect } from 'react';
import { create } from 'zustand';
import { LIMITS } from '@/lib/constants';
import { firebase } from '@/lib/firebase/client';
import type { PublicProfile } from '@/types/models';

export const toProfile = (uid: string, d: DocumentData): PublicProfile => ({
  uid, username: d.username, displayName: d.displayName, bio: d.bio ?? '', avatarUrl: d.avatarUrl ?? null,
  discoverable: typeof d.discoverable === 'boolean' ? d.discoverable : undefined,
  ...(d.bioVisibility === 'contacts' ? { bioVisibility: 'contacts' as const } : {}),
});

const TTL_MS = 10 * 60_000;

interface ProfileCache {
  /** null means the account no longer exists. */
  byId: Record<string, PublicProfile | null>;
}

export const useProfileCache = create<ProfileCache>(() => ({ byId: {} }));
const fetchedAt = new Map<string, number>();

const inFlight = new Map<string, Promise<unknown>>();

export function putProfiles(profiles: PublicProfile[]) {
  for (const p of profiles) fetchedAt.set(p.uid, Date.now());
  useProfileCache.setState((s) => ({ byId: { ...s.byId, ...Object.fromEntries(profiles.map((p) => [p.uid, p])) } }));
}

/** At most one read per person every ten minutes, shared by every component. */
export async function loadProfile(uid: string, force = false): Promise<PublicProfile | null | undefined> {
  const cached = () => useProfileCache.getState().byId[uid];
  const running = inFlight.get(uid);
  if (running) await running;
  if (running || (!force && Date.now() - (fetchedAt.get(uid) ?? 0) < TTL_MS)) return cached();
  fetchedAt.set(uid, Date.now());
  const read = getDoc(doc(firebase().db, 'publicProfiles', uid))
    .then((snapshot) => {
      useProfileCache.setState((s) => ({
        byId: { ...s.byId, [uid]: snapshot.exists() ? toProfile(uid, snapshot.data()) : null },
      }));
    })
    .catch(() => { fetchedAt.delete(uid); })
    .finally(() => inFlight.delete(uid));
  inFlight.set(uid, read);
  await read;
  return cached();
}

export function useProfiles(uids: string[]) {
  const byId = useProfileCache((s) => s.byId);
  const key = uids.join(',');
  useEffect(() => { key.split(',').filter(Boolean).forEach((id) => void loadProfile(id)); }, [key]);
  return byId;
}

export function useProfile(uid: string | null | undefined): PublicProfile | null | undefined {
  const profile = useProfileCache((s) => (uid ? s.byId[uid] : undefined));
  useEffect(() => { if (uid) void loadProfile(uid); }, [uid]);
  return profile;
}

export { displayNameOf } from './names';

/** Indexed prefix search on username; never downloads the directory. */
export async function searchProfiles(term: string, max = 10): Promise<PublicProfile[]> {
  const prefix = term.trim().toLowerCase().replace(/^@/, '');
  if (!/^[a-z0-9_]{2,20}$/.test(prefix)) return [];
  const snapshot = await getDocs(query(
    collection(firebase().db, 'publicProfiles'),
    where('discoverable', '==', true),
    orderBy('username'), startAt(prefix), endAt(`${prefix}\uf8ff`),
    limit(Math.min(max, LIMITS.contactSearch)),
  ));
  const results = snapshot.docs.map((d) => toProfile(d.id, d.data()));
  putProfiles(results);
  return results;
}
