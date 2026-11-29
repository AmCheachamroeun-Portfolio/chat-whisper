'use client';

import { useEffect, useState } from 'react';
import { useUid } from '@/features/auth/session';
import { searchProfiles } from '@/features/profile/profiles';
import type { PublicProfile } from '@/types/models';

type Result = { term: string; people: PublicProfile[]; failed: boolean };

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
        () => { if (live) setResult({ term: clean, people: [], failed: true }); },
      );
    }, 350);
    return () => { live = false; clearTimeout(timer); };
  }, [clean, active, uid]);

  const current = active && result?.term === clean ? result : null;
  return { active, searching: active && !current, people: current?.people ?? [], failed: current?.failed ?? false };
}
