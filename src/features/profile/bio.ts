'use client';

import { doc, getDoc } from 'firebase/firestore';
import { useEffect } from 'react';
import { create } from 'zustand';
import { firebase } from '@/lib/firebase/client';
import type { PublicProfile } from '@/types/models';

/**
 * "About" text limited to contacts is kept outside the public profile. The database
 * rules decide who may read it; a refusal simply means there is nothing to show.
 */
const useRestricted = create<Record<string, { text: string; readable: boolean }>>(() => ({}));

export async function loadRestrictedBio(uid: string) {
  try {
    const snapshot = await getDoc(doc(firebase().db, 'profileDetails', uid));
    useRestricted.setState({ [uid]: { text: (snapshot.data()?.bio as string | undefined) ?? '', readable: true } });
  } catch {
    useRestricted.setState({ [uid]: { text: '', readable: false } });
  }
}

export const forgetRestrictedBios = () => useRestricted.setState({}, true);

/**
 * The About text the viewer may see. `known` is false while it is being fetched or
 * when it can't be read, so an editor never saves a blank over text it hasn't seen.
 */
export function useBio(profile: PublicProfile | null | undefined): { text: string; known: boolean } {
  const restricted = profile?.bioVisibility === 'contacts';
  const uid = profile?.uid;
  const found = useRestricted((s) => (uid ? s[uid] : undefined));
  useEffect(() => { if (restricted && uid) void loadRestrictedBio(uid); }, [restricted, uid]);
  if (!profile) return { text: '', known: false };
  if (!restricted) return { text: profile.bio, known: true };
  return { text: found?.text ?? '', known: found?.readable === true };
}
