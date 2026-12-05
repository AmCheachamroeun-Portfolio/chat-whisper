'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { LIMITS } from '@/lib/constants';
import type { Message } from '@/types/models';

/** A particular message, or the first one from someone else after a time. */
export type SeekTarget = { id: string } | { since: number; uid: string };

export type SeekFailure = 'missing' | 'too_far';

interface History {
  messages: Message[];
  hasMore: boolean;
  loadingOlder: boolean;
  loadOlder: () => Promise<void> | void;
}

const STALL_MS = 12_000;

/**
 * Walks back through history, one page at a time, until a message is loaded.
 * Bounded: after LIMITS.seekPages pages it stops and says so, so following an old
 * reference can never download a whole conversation unasked.
 */
export function useSeek(history: History, onFound: (id: string) => void, onFail: (reason: SeekFailure, target: SeekTarget) => void) {
  const [seek, setSeek] = useState<{ target: SeekTarget; at: number } | null>(null);
  const pages = useRef(0);
  const latest = useRef({ history, onFound, onFail });
  useEffect(() => { latest.current = { history, onFound, onFail }; });

  const start = useCallback((target: SeekTarget) => {
    pages.current = 0;
    setSeek({ target, at: Date.now() });
  }, []);
  const cancel = useCallback(() => setSeek(null), []);

  useEffect(() => {
    if (!seek) return;
    const giveUp = (reason: SeekFailure) => { setSeek(null); latest.current.onFail(reason, seek.target); };
    const step = () => {
      const { history: now, onFound: found } = latest.current;
      const { target } = seek;
      const oldest = now.messages[0];
      const match = 'id' in target
        ? now.messages.find((m) => m.id === target.id)
        : oldest && (oldest.createdAt <= target.since || !now.hasMore)
          ? now.messages.find((m) => m.senderId !== target.uid && m.createdAt > target.since)
          : undefined;
      if (match) { setSeek(null); found(match.id); return; }
      if (!now.hasMore) return giveUp('missing');
      if (pages.current >= LIMITS.seekPages) return giveUp('too_far');
      pages.current += 1;
      void now.loadOlder();
    };
    const next = history.loadingOlder ? undefined : setTimeout(step, 80);
    // Nothing changing at all means the page could not be fetched.
    const stalled = setTimeout(() => giveUp('too_far'), STALL_MS);
    return () => { clearTimeout(next); clearTimeout(stalled); };
  }, [seek, history.messages, history.loadingOlder]);

  return { seeking: seek !== null, start, cancel };
}
