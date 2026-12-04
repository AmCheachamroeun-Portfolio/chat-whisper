'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Spinner } from '@/components/ui/spinner';
import { useUid } from '@/features/auth/session';
import { MessageText } from '@/features/chat/message-bubble';
import { requestJump } from '@/features/chat/jump-request';
import { isShownTo, mergeMessages } from '@/features/chat/model';
import { cachedMessages } from '@/features/chat/repository';
import { useEntries } from '@/features/conversations/workspace';
import { displayNameOf, useProfiles } from '@/features/profile/profiles';
import { LIMITS } from '@/lib/constants';
import type { Message } from '@/types/models';
import { formatListTime } from '@/utils/format';
import { isSearching, matches, NO_CRITERIA, type Criteria } from './criteria';
import { historyPages } from './history';
import { DateAndSender, KindChips } from './search-fields';

const SHOWN = 60;

/**
 * Searches across the conversations in this person's list. It reads what is saved
 * on this device; a button reads one bounded page from the most recent ones.
 * No search service is involved and nothing is sent anywhere.
 */
export function GlobalSearch({ initialQuery, onClose }: { initialQuery: string; onClose: () => void }) {
  const uid = useUid();
  const router = useRouter();
  const entries = useEntries();
  const [criteria, setCriteria] = useState<Criteria>({ ...NO_CRITERIA, query: initialQuery });
  const [saved, setSaved] = useState<Record<string, Message[]> | null>(null);
  const [online, setOnline] = useState<Record<string, Message[]>>({});
  const [checked, setChecked] = useState<{ count: number; failed: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const key = entries.map((e) => e.conversation.id).sort().join(',');

  useEffect(() => {
    let current = true;
    Promise.all(key.split(',').filter(Boolean).map(async (cid) => [cid, await cachedMessages(cid).catch(() => [])] as const))
      .then((pairs) => { if (current) setSaved(Object.fromEntries(pairs)); });
    return () => { current = false; };
  }, [key]);

  const recent = useMemo(
    () => [...entries].sort((a, b) => b.conversation.lastActivityAt - a.conversation.lastActivityAt).slice(0, LIMITS.searchChats),
    [entries],
  );

  const checkOnline = async () => {
    setBusy(true);
    const pages = await Promise.allSettled(recent.map(async (e) => [e.conversation.id, (await historyPages(e.conversation.id)(null, criteria.to)).messages] as const));
    const read = pages.flatMap((p) => (p.status === 'fulfilled' ? [p.value] : []));
    setOnline(Object.fromEntries(read));
    setChecked({ count: read.length, failed: pages.length - read.length });
    setBusy(false);
  };

  const active = isSearching(criteria);
  const results = useMemo(() => {
    if (!active || !saved) return { shown: [], total: 0 };
    const found = entries.flatMap((entry) => {
      const cid = entry.conversation.id;
      return mergeMessages(saved[cid] ?? [], online[cid] ?? [])
        .filter((m) => isShownTo(m, entry.state) && matches(m, criteria))
        .map((message) => ({ entry, message }));
    }).sort((a, b) => b.message.createdAt - a.message.createdAt);
    return { shown: found.slice(0, SHOWN), total: found.length };
  }, [active, saved, online, entries, criteria]);

  const profiles = useProfiles([...new Set(results.shown.map((r) => r.message.senderId))].sort());

  const open = (cid: string, id: string) => {
    requestJump(cid, id);
    onClose();
    router.push(`/chats/${cid}`);
  };

  // A different end date means the online page has to be read again.
  const change = (next: Criteria) => {
    if (next.to !== criteria.to) { setOnline({}); setChecked(null); }
    setCriteria(next);
  };

  return (
    <Dialog open onClose={onClose} title="Search messages">
      <div className="space-y-2.5">
        <input type="search" autoFocus className="field" placeholder="Words to find" aria-label="Words to find" value={criteria.query} onChange={(e) => change({ ...criteria, query: e.target.value })} />
        <KindChips criteria={criteria} onChange={change} />
        <DateAndSender criteria={criteria} onChange={change} />
      </div>
      <div className="mt-3">
        {!saved ? <div className="flex justify-center py-6"><Spinner label="Reading saved messages" /></div>
          : !active ? <p className="py-4 text-center text-[13.5px] text-faint">Type a word or choose a filter.</p>
          : results.shown.length === 0 ? <p className="py-4 text-center text-[13.5px] text-faint">Nothing found in what has been searched so far.</p>
          : (
            <ul aria-label="Search results" className="-mx-2">
              {results.shown.map(({ entry, message }) => (
                <li key={`${entry.conversation.id}/${message.id}`}>
                  <button type="button" onClick={() => open(entry.conversation.id, message.id)} className="block w-full rounded-control px-2 py-2 text-left text-[13.5px] hover:bg-hover">
                    <span className="flex justify-between gap-3 text-[12px] text-faint">
                      <span className="truncate font-semibold">{entry.title} · {message.senderId === uid ? 'You' : displayNameOf(profiles[message.senderId])}</span>
                      <span className="shrink-0">{formatListTime(message.createdAt)}</span>
                    </span>
                    <MessageText text={message.text || message.attachment?.name || ''} query={criteria.query} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        {results.total > results.shown.length && <p className="pt-2 text-center text-[12.5px] text-faint">Showing the newest {results.shown.length} of {results.total}.</p>}
      </div>
      <div className="mt-3 border-t border-line pt-3 text-center">
        <p role="status" className="text-[12.5px] text-faint">
          {checked
            ? `Searched messages saved on this device, plus the newest ${LIMITS.searchBatch} of ${checked.count} recent conversations.${checked.failed ? ` ${checked.failed} couldn’t be read.` : ''} Older history isn’t included; search inside a conversation to go further back.`
            : 'Searching only messages saved on this device, in the conversations listed. Results may be incomplete.'}
        </p>
        <Button variant="secondary" size="sm" className="mt-2" loading={busy} disabled={!recent.length} onClick={() => void checkOnline()}>
          Also check recent messages online
        </Button>
      </div>
    </Dialog>
  );
}
