'use client';

import { Search, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { IconButton } from '@/components/ui/button';
import { displayNameOf } from '@/features/profile/names';
import type { Message, PublicProfile } from '@/types/models';
import { cn } from '@/utils/cn';
import { formatDayLabel, formatTime } from '@/utils/format';
import { MessageText } from './message-bubble';
import { matchesSearch, mergeMessages } from './model';

type Filter = 'all' | 'media' | 'links';

/** Searches only messages already on this device. It makes no server reads. */
export function MessageSearch({ loadSaved, loaded, profiles, uid, onJump, onClose }: {
  /** Messages already stored on this device. Must keep the same identity between renders. */
  loadSaved: () => Promise<Message[]>;
  loaded: Message[];
  profiles: Record<string, PublicProfile | null>;
  uid: string;
  onJump: (id: string) => void;
  onClose: () => void;
}) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [cached, setCached] = useState<Message[]>([]);

  useEffect(() => {
    loadSaved().then(setCached, () => {});
  }, [loadSaved]);

  const results = useMemo(() => {
    const needle = query.trim();
    if (!needle && filter === 'all') return { shown: [], total: 0 };
    const found = mergeMessages(cached, loaded)
      .filter((m) => m.type !== 'system' && m.deletedAt === null)
      .filter((m) => filter !== 'media' || m.attachment)
      .filter((m) => filter !== 'links' || /https?:\/\//i.test(m.text))
      .filter((m) => matchesSearch(`${m.text} ${m.attachment?.name ?? ''}`, needle))
      .reverse();
    return { shown: found.slice(0, 50), total: found.length };
  }, [cached, loaded, query, filter]);

  const loadedIds = useMemo(() => new Set(loaded.map((m) => m.id)), [loaded]);

  return (
    <div className="glass-strong animate-rise mx-2 mt-1.5 overflow-hidden rounded-[19px] md:mx-2 md:mt-0" onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } }}>
      <div className="flex items-center gap-2 px-3 pt-2">
        <Search className="ml-1 size-4 shrink-0 text-faint" aria-hidden="true" />
        <input autoFocus type="search" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search this conversation" placeholder="Search messages on this device" className="h-9 min-w-0 flex-1 bg-transparent text-[16px] outline-none md:text-[14.5px]" />
        <IconButton label="Close search" onClick={onClose} className="!size-8"><X className="size-4" /></IconButton>
      </div>
      <div className="flex gap-1 px-3 pt-1 pb-2.5" role="group" aria-label="Filter results">
        {(['all', 'media', 'links'] as const).map((f) => (
          <button key={f} type="button" aria-pressed={filter === f} onClick={() => setFilter(f)} className={cn('h-7 rounded-full px-3 text-[12.5px] font-medium capitalize', filter === f ? 'bg-accent-soft text-accent-text' : 'text-faint hover:text-ink')}>{f === 'media' ? 'Attachments' : f}</button>
        ))}
      </div>
      {(query.trim() || filter !== 'all') && (
        <div className="scroll-area max-h-[min(16rem,40dvh)] border-t border-line">
          {results.shown.length === 0 ? (
            <p className="px-4 py-5 text-center text-[13.5px] text-faint">Nothing found in messages saved on this device. Scroll up to load older history, then search again.</p>
          ) : (
            <ul aria-label="Search results">
              {results.shown.map((m) => (
                <li key={m.id}>
                  <button type="button" disabled={!loadedIds.has(m.id)} onClick={() => onJump(m.id)} className="block w-full px-4 py-2 text-left text-[13.5px] hover:bg-hover disabled:cursor-default">
                    <span className="flex justify-between gap-3 text-[12px] text-faint">
                      <span className="font-semibold">{m.senderId === uid ? 'You' : displayNameOf(profiles[m.senderId])}</span>
                      <span>{formatDayLabel(m.createdAt)}, {formatTime(m.createdAt)}</span>
                    </span>
                    <MessageText text={m.text || m.attachment?.name || ''} query={query} />
                  </button>
                </li>
              ))}
            </ul>
          )}
          {results.total > results.shown.length && <p className="border-t border-line px-4 py-2 text-center text-[12.5px] text-faint">Showing the newest {results.shown.length} of {results.total}. Add a word to narrow it down.</p>}
        </div>
      )}
    </div>
  );
}
