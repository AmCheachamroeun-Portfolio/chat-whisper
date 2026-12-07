'use client';

import { Check } from 'lucide-react';
import { useState } from 'react';
import { Spinner } from '@/components/ui/spinner';
import { useContacts } from '@/features/contacts/hooks';
import { PersonRow } from '@/features/contacts/person-row';
import { usePeopleSearch } from '@/features/contacts/use-people-search';
import { useProfiles } from '@/features/profile/profiles';
import type { PublicProfile } from '@/types/models';
import { cn } from '@/utils/cn';

/** Contacts first; typing searches everyone by username. */
export function MemberPicker({ selected, onChange, exclude = [], max }: {
  selected: string[];
  onChange: (ids: string[]) => void;
  exclude?: string[];
  max: number;
}) {
  const [term, setTerm] = useState('');
  const contacts = useContacts();
  const profiles = useProfiles([...(contacts ?? []), ...selected]);
  const search = usePeopleSearch(term);
  const list = (search.active ? search.people : (contacts ?? []).flatMap((id) => profiles[id] ?? []))
    .filter((p) => !exclude.includes(p.uid));
  const toggle = (id: string) =>
    onChange(selected.includes(id) ? selected.filter((s) => s !== id) : [...selected, id].slice(0, max));

  return (
    <div>
      <input type="search" className="field" placeholder="Search by username" aria-label="Search people by username" autoCapitalize="none" value={term} onChange={(e) => setTerm(e.target.value)} />
      {selected.length > 0 && (
        <ul className="mt-2 flex flex-wrap gap-1.5" aria-label="Selected people">
          {selected.map((id) => (
            <li key={id}>
              <button type="button" onClick={() => toggle(id)} className="h-8 rounded-full bg-accent-soft px-3 text-[13px] font-medium text-accent-text">
                {(profiles[id] as PublicProfile | undefined)?.displayName ?? '…'} <span aria-hidden="true">×</span><span className="sr-only">Remove</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <ul className="mt-2">
        {search.searching && <li className="flex justify-center py-5"><Spinner label="Searching" /></li>}
        {!search.searching && list.length === 0 && (
          <li className="py-5 text-center text-[13.5px] text-faint">{search.failed ? 'Search failed. Check your connection.' : search.active ? 'No one found with that username.' : 'Search by username to find people.'}</li>
        )}
        {list.map((p) => {
          const on = selected.includes(p.uid);
          return (
            <li key={p.uid}>
              <PersonRow profile={p} query={term} trailing={
                <button type="button" role="checkbox" aria-checked={on} aria-label={`Select ${p.displayName}`} onClick={() => toggle(p.uid)} disabled={!on && selected.length >= max}
                  className={cn('mr-1 flex size-7 items-center justify-center rounded-full border transition-colors disabled:opacity-40', on ? 'border-accent bg-accent text-accent-ink' : 'border-line-strong')}>
                  {on && <Check className="size-4" />}
                </button>
              } />
            </li>
          );
        })}
      </ul>
    </div>
  );
}
