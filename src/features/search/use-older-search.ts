'use client';

import { useCallback, useRef, useState } from 'react';
import type { Message } from '@/types/models';

export interface HistoryPage {
  messages: Message[];
  /** Where the next page starts. Opaque to the search. */
  cursor: unknown;
  /** True when there is nothing older. */
  done: boolean;
}

export type FetchPage = (cursor: unknown, to: number | null) => Promise<HistoryPage>;

/** Pages read for one press of "Search older messages". */
const PAGES_PER_STEP = 3;

interface State {
  /** The upper date bound this walk started from. */
  to: number | null;
  messages: Message[];
  cursor: unknown;
  /** Everything from the starting point back to this time has been read. */
  reached: number | null;
  done: boolean;
  busy: boolean;
  error: string;
}

const fresh = (to: number | null): State => ({ to, messages: [], cursor: null, reached: null, done: false, busy: false, error: '' });

/**
 * Reads further back on request, a few bounded pages at a time. Nothing is read
 * until asked, and it stops at the start date when one is set.
 */
export function useOlderSearch(fetchPage: FetchPage | undefined, from: number | null, to: number | null) {
  const [stored, setStored] = useState<State>(() => fresh(to));
  // A different end date starts a different walk.
  const state = stored.to === to ? stored : fresh(to);
  const running = useRef(false);

  const reachedStart = state.done || (from !== null && state.reached !== null && state.reached < from);

  const more = useCallback(async () => {
    if (!fetchPage || running.current) return;
    running.current = true;
    let next: State = { ...state, busy: true, error: '' };
    setStored(next);
    try {
      for (let page = 0; page < PAGES_PER_STEP && !next.done; page += 1) {
        const found = await fetchPage(next.cursor, to);
        next = {
          ...next, messages: [...next.messages, ...found.messages], cursor: found.cursor, done: found.done,
          reached: found.messages.at(-1)?.createdAt ?? next.reached,
        };
        setStored(next);
        if (from !== null && next.reached !== null && next.reached < from) break;
      }
      setStored({ ...next, busy: false });
    } catch (e) {
      setStored({ ...next, busy: false, error: e instanceof Error && e.name === 'ClientError' ? e.message : 'Couldn’t read older messages. Try again.' });
    } finally {
      running.current = false;
    }
  }, [fetchPage, state, from, to]);

  return { ...state, reachedStart, more };
}
