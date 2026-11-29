'use client';

import { getDocs, limit, onSnapshot, orderBy, query, startAfter, type DocumentSnapshot } from 'firebase/firestore';
import { useCallback, useEffect, useRef, useState } from 'react';
import { LIMITS } from '@/lib/constants';
import type { Member, Message } from '@/types/models';
import { applyLiveWindow, mergeMessages } from './model';
import { membersCol, messagesCol, toMember, toMessage } from './repository';

interface State {
  messages: Message[];
  loading: boolean;
  exhausted: boolean;
  loadingOlder: boolean;
  fromCache: boolean;
  error: 'denied' | 'failed' | null;
}

const start: State = { messages: [], loading: true, exhausted: false, loadingOlder: false, fromCache: true, error: null };

/**
 * Listens to the latest page of one conversation and pages backwards on demand.
 * Mount with key={conversationId} so state never leaks between conversations.
 */
export function useMessages(cid: string) {
  const [state, setState] = useState<State>(start);
  const cursors = useRef(new Map<string, DocumentSnapshot>());
  const busy = useRef(false);

  useEffect(() => onSnapshot(
    query(messagesCol(cid), orderBy('createdAt', 'desc'), limit(LIMITS.messagePage)),
    { includeMetadataChanges: true },
    (snapshot) => {
      snapshot.docs.forEach((d) => cursors.current.set(d.id, d));
      const incoming = snapshot.docs.map(toMessage);
      const ids = new Set(incoming.map((m) => m.id));
      const fromCache = snapshot.metadata.fromCache;
      setState((s) => {
        // A pending message that vanished was rejected; the outbox shows it as failed.
        const rejected = new Set(s.messages.filter((m) => m.pending && !ids.has(m.id)).map((m) => m.id));
        const { messages, reset } = applyLiveWindow(s.messages, incoming, rejected);
        return {
          ...s,
          messages,
          fromCache,
          loading: fromCache && incoming.length === 0 && navigator.onLine,
          exhausted: reset ? false : s.exhausted || (!fromCache && s.messages.length === 0 && incoming.length < LIMITS.messagePage),
          error: null,
        };
      });
    },
    (error) => setState((s) => ({ ...s, loading: false, error: error.code === 'permission-denied' ? 'denied' : 'failed' })),
  ), [cid]);

  const oldestId = state.messages[0]?.id;
  const loadOlder = useCallback(async () => {
    const cursor = oldestId ? cursors.current.get(oldestId) : undefined;
    if (!cursor || busy.current) return;
    busy.current = true;
    setState((s) => ({ ...s, loadingOlder: true }));
    try {
      const page = await getDocs(query(messagesCol(cid), orderBy('createdAt', 'desc'), startAfter(cursor), limit(LIMITS.messagePage)));
      page.docs.forEach((d) => cursors.current.set(d.id, d));
      setState((s) => ({
        ...s,
        loadingOlder: false,
        messages: mergeMessages(page.docs.map(toMessage), s.messages),
        exhausted: !page.metadata.fromCache && page.size < LIMITS.messagePage,
      }));
    } catch {
      setState((s) => ({ ...s, loadingOlder: false }));
    } finally {
      busy.current = false;
    }
  }, [cid, oldestId]);

  const hasMore = !state.exhausted && state.messages.length >= LIMITS.messagePage;
  return { ...state, hasMore, loadOlder };
}

/** Member roles and read positions for the open conversation only. */
export function useMembers(cid: string) {
  const [members, setMembers] = useState<Member[]>([]);
  useEffect(() => onSnapshot(membersCol(cid), (s) => setMembers(s.docs.map(toMember)), () => setMembers([])), [cid]);
  return members;
}
