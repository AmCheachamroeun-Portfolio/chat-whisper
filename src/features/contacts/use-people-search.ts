'use client';

import { useEffect, useState } from 'react';
import { useUid } from '@/features/auth/session';
import { searchProfiles } from '@/features/profile/profiles';
import type { PublicProfile } from '@/types/models';

type Result = { term: string; people: PublicProfile[]; failed: boolean };

/**
 * What to tell someone when a search shows nothing. A search that could not run is a
 * different thing from one that found nobody, and must never be reported as "No matches".
 */
export function emptySearchMessage(needle: string, failed: boolean): { title: string; body: string } {
  if (failed) return { title: 'Search isn’t working right now', body: 'We couldn’t look people up. Check your connection and try again.' };
  return { title: 'No matches', body: needle.length < 2 ? 'Type at least two characters.' : 'Usernames are matched from the beginning.' };
}

export function usePeopleSearch(term: string) {
  const uid = useUid();
  const clean = term.trim().toLowerCase().replace(/^@/, '');
  const [result, setResult] = useState<Result | null>(null);
  const active = clean.length >= 2;

  useEffect(() => {
    if (!active) return;
    let live = true;
    const timer = setTimeout(() => {
      searchProfiles(clean).then(
        (people) => { if (live) setResult({ term: clean, people: people.filter((p) => p.uid !== uid), failed: false }); },
        (error) => {
          // The browser console holds the real reason, for example a missing index with a link to create it.
          console.error('[ChatWhisper] People search failed:', error);
          if (live) setResult({ term: clean, people: [], failed: true });
        },
      );
    }, 350);
    return () => { live = false; clearTimeout(timer); };
  }, [clean, active, uid]);

  const current = active && result?.term === clean ? result : null;
  return { active, searching: active && !current, people: current?.people ?? [], failed: current?.failed ?? false };
}
