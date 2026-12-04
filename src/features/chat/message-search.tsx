'use client';

import { Search, SlidersHorizontal, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Button, IconButton } from '@/components/ui/button';
import { displayNameOf } from '@/features/profile/names';
import { isSearching, matches, NO_CRITERIA, type Criteria } from '@/features/search/criteria';
import { DateAndSender, KindChips } from '@/features/search/search-fields';
import { useOlderSearch, type FetchPage } from '@/features/search/use-older-search';
import type { Message, PublicProfile } from '@/types/models';
import { cn } from '@/utils/cn';
import { formatDayLabel, formatTime } from '@/utils/format';
import { MessageText } from './message-bubble';
import { mergeMessages } from './model';

const SHOWN = 50;

/**
 * Searches messages already on this device without any server reads. Older history
 * is read only when asked for, a bounded amount at a time, and the footer always
 * says how much has actually been covered.
 */
export function MessageSearch({ loadSaved, loaded, profiles, uid, senders, complete, fetchPage, isVisible, onJump, onClose }: {
  /** Messages already stored on this device. Must keep the same identity between renders. */
  loadSaved: () => Promise<Message[]>;
  loaded: Message[];
  profiles: Record<string, PublicProfile | null>;
  uid: string;
  senders?: Array<{ uid: string; name: string }>;
  /** The whole conversation is already loaded. */
  complete?: boolean;
  /** Reads older history from the server. Without it, search stays on this device. */
  fetchPage?: FetchPage;
  /** Leaves out what this person removed from their view. */
  isVisible?: (m: Message) => boolean;
  onJump: (id: string) => void;
  onClose: () => void;
}) {
  const [criteria, setCriteria] = useState<Criteria>(NO_CRITERIA);
  const [filtering, setFiltering] = useState(false);
  const [cached, setCached] = useState<Message[]>([]);
  const older = useOlderSearch(fetchPage, criteria.from, criteria.to);
  const active = isSearching(criteria);

  useEffect(() => {
    loadSaved().then(setCached, () => {});
  }, [loadSaved]);

  const results = useMemo(() => {
    if (!active) return { shown: [], total: 0, searched: 0 };
    // Later sources win, so an edit or deletion seen live replaces an older copy.
    const known = mergeMessages(mergeMessages(cached, older.messages), loaded).filter((m) => !isVisible || isVisible(m));
    const found = known.filter((m) => matches(m, criteria)).reverse();
    return { shown: found.slice(0, SHOWN), total: found.length, searched: known.length };
  }, [active, cached, older.messages, loaded, isVisible, criteria]);

  const everything = !!complete || (older.done && criteria.to === null);
  const coverage = everything ? `Searched the whole conversation (${results.searched} messages).`
    : older.done || older.reachedStart ? 'Searched all of the chosen dates.'
    : older.reached !== null ? `Searched back to ${formatDayLabel(older.reached)}, plus other messages saved on this device. Older ones are not included yet.`
    : `Searched only the ${results.searched} messages saved on this device. Older history may be missing.`;

  return (
    <div className="glass-strong animate-rise mx-2 mt-1.5 overflow-hidden rounded-[19px] md:mx-2 md:mt-0" onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } }}>
      <div className="flex items-center gap-1 px-3 pt-2">
        <Search className="ml-1 mr-1 size-4 shrink-0 text-faint" aria-hidden="true" />
        <input autoFocus type="search" value={criteria.query} onChange={(e) => setCriteria({ ...criteria, query: e.target.value })} aria-label="Search this conversation" placeholder="Search this conversation" className="h-9 min-w-0 flex-1 bg-transparent text-[16px] outline-none md:text-[14.5px]" />
        <IconButton label={filtering ? 'Hide sender and date filters' : 'Filter by sender and date'} aria-expanded={filtering} onClick={() => setFiltering(!filtering)}
          className={cn('!size-8', (criteria.sender || criteria.from !== null || criteria.to !== null) && 'text-accent-text')}><SlidersHorizontal className="size-4" /></IconButton>
        <IconButton label="Close search" onClick={onClose} className="!size-8"><X className="size-4" /></IconButton>
      </div>
      <div className="space-y-2 px-3 pt-1 pb-2.5">
        <KindChips criteria={criteria} onChange={setCriteria} />
        {filtering && <DateAndSender criteria={criteria} onChange={setCriteria} senders={senders} />}
      </div>
      {active && (
        <div className="scroll-area max-h-[min(18rem,40dvh)] border-t border-line">
          {results.shown.length === 0 ? (
            <p className="px-4 py-4 text-center text-[13.5px] text-faint">Nothing found.</p>
          ) : (
            <ul aria-label="Search results">
              {results.shown.map((m) => (
                <li key={m.id}>
                  <button type="button" onClick={() => onJump(m.id)} className="block w-full px-4 py-2 text-left text-[13.5px] hover:bg-hover">
                    <span className="flex justify-between gap-3 text-[12px] text-faint">
                      <span className="font-semibold">{m.senderId === uid ? 'You' : displayNameOf(profiles[m.senderId])}</span>
                      <span>{formatDayLabel(m.createdAt)}, {formatTime(m.createdAt)}</span>
                    </span>
                    <MessageText text={m.text || m.attachment?.name || ''} query={criteria.query} />
                  </button>
                </li>
              ))}
            </ul>
          )}
          {results.total > results.shown.length && <p className="border-t border-line px-4 py-2 text-center text-[12.5px] text-faint">Showing the newest {results.shown.length} of {results.total}. Add a word to narrow it down.</p>}
          <div className="border-t border-line px-4 py-2.5 text-center">
            <p role="status" className="text-[12.5px] text-faint">{coverage}</p>
            {older.error && <p role="alert" className="mt-1 text-[12.5px] text-danger">{older.error}</p>}
            {fetchPage && !everything && !older.reachedStart && (
              <Button variant="ghost" size="sm" className="mt-1" loading={older.busy} onClick={() => void older.more()}>Search older messages</Button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
