'use client';

import {
  documentId, getDoc, getDocs, limit, onSnapshot, orderBy, query, startAfter, doc, Timestamp, waitForPendingWrites, where,
  type DocumentSnapshot,
} from 'firebase/firestore';
import { useCallback, useEffect, useRef, useState } from 'react';
import { LIMITS } from '@/lib/constants';
import { firebase } from '@/lib/firebase/client';
import type { Member, Message, Receipt } from '@/types/models';
import { applyLiveWindow, applyUpdates, onlyHeld } from './model';
import { membersCol, messagesCol, onMessageWritten, receiptsCol, toMember, toMessage, toReceipt } from './repository';

/** The live window grows with new arrivals, so recent messages keep updating, up to this many pages. */
const MAX_LIVE_PAGES = 4;
/** Widening re-reads the window, so wait until this many messages have slid out of it. */
const SLIDE_ALLOWANCE = 10;
/** Older pages that stay live. Pages loaded beyond this are read once. */
const MAX_OLDER_LISTENERS = 4;
/** Most recent edits and deletions followed for the pages that were read once. */
const CHANGES_LIMIT = 50;

interface State {
  messages: Message[];
  loading: boolean;
  exhausted: boolean;
  loadingOlder: boolean;
  fromCache: boolean;
  error: 'denied' | 'failed' | null;
  /** Goes up when history is reset after a long disconnect. */
  epoch: number;
  /** Set once a page has been read without a listener: changes after this time are followed. */
  followSince: number | null;
}

const start: State = {
  messages: [], loading: true, exhausted: false, loadingOlder: false, fromCache: true, error: null, epoch: 0,
  followSince: null,
};

/**
 * Listens to the latest messages of one conversation and pages backwards on demand.
 * Every listener is bounded. Mount with key={conversationId} so state never leaks.
 */
export function useMessages(cid: string) {
  const [state, setState] = useState<State>(start);
  const [livePages, setLivePages] = useState(1);
  const cursors = useRef(new Map<string, DocumentSnapshot>());
  const delivered = useRef(new Set<string>());
  const olderListeners = useRef(new Map<string, () => void>());
  const readOnce = useRef(new Set<string>());
  const busy = useRef(false);
  const windowSize = livePages * LIMITS.messagePage;

  useEffect(() => onSnapshot(
    query(messagesCol(cid), orderBy('createdAt', 'desc'), limit(windowSize)),
    { includeMetadataChanges: true },
    (snapshot) => {
      snapshot.docs.forEach((d) => cursors.current.set(d.id, d));
      const incoming = snapshot.docs.map(toMessage);
      const ids = new Set(incoming.map((m) => m.id));
      const fromCache = snapshot.metadata.fromCache;
      setState((s) => {
        // A pending message that vanished was rejected; the outbox shows it as failed.
        const rejected = new Set(s.messages.filter((m) => m.pending && !ids.has(m.id)).map((m) => m.id));
        const { messages, reset } = applyLiveWindow(s.messages, incoming, rejected, windowSize);
        return {
          ...s,
          messages,
          fromCache,
          loading: fromCache && incoming.length === 0 && navigator.onLine,
          exhausted: reset ? false : s.exhausted || (!fromCache && s.messages.length === 0 && incoming.length < windowSize),
          error: null,
          loadingOlder: reset ? false : s.loadingOlder,
          epoch: reset ? s.epoch + 1 : s.epoch,
          followSince: reset ? null : s.followSince,
        };
      });
      if (!fromCache) {
        const seen = delivered.current;
        const slidOut = [...seen].filter((id) => !ids.has(id)).length;
        // Nothing in common means a long disconnect, not gradual sliding.
        if (slidOut === seen.size) seen.clear();
        ids.forEach((id) => seen.add(id));
        if (slidOut >= SLIDE_ALLOWANCE && seen.size > ids.size && livePages < MAX_LIVE_PAGES) setLivePages(livePages + 1);
      }
    },
    (error) => setState((s) => ({ ...s, loading: false, error: error.code === 'permission-denied' ? 'denied' : 'failed' })),
  ), [cid, livePages, windowSize]);

  // Older listeners end with the chat, or when history is reset.
  useEffect(() => {
    const listeners = olderListeners.current;
    const once = readOnce.current;
    return () => {
      listeners.forEach((stop) => stop());
      listeners.clear();
      once.clear();
      busy.current = false;
    };
  }, [cid, state.epoch]);

  const oldestId = state.messages[0]?.id;
  const loadOlder = useCallback(async () => {
    const cursor = oldestId ? cursors.current.get(oldestId) : undefined;
    if (!oldestId || !cursor || busy.current || olderListeners.current.has(oldestId)) return;
    busy.current = true;
    const epoch = state.epoch;
    setState((s) => ({ ...s, loadingOlder: true }));

    const page = query(messagesCol(cid), orderBy('createdAt', 'desc'), startAfter(cursor), limit(LIMITS.messagePage));
    const finish = () => {
      busy.current = false;
      setState((s) => ({ ...s, loadingOlder: false }));
    };
    const accept = (docs: DocumentSnapshot[], fromCache: boolean) => {
      docs.forEach((d) => cursors.current.set(d.id, d));
      const incoming = docs.map(toMessage);
      setState((s) => (s.epoch !== epoch ? s : {
        ...s,
        messages: applyUpdates(s.messages, incoming),
        // Only a server answer can say there is nothing older.
        exhausted: s.exhausted || (!fromCache && docs.length < LIMITS.messagePage),
      }));
    };

    if (olderListeners.current.size < MAX_OLDER_LISTENERS) {
      olderListeners.current.set(oldestId, onSnapshot(
        page,
        { includeMetadataChanges: true },
        (snapshot) => {
          accept(snapshot.docs, snapshot.metadata.fromCache);
          if (busy.current && (!snapshot.metadata.fromCache || !navigator.onLine)) finish();
        },
        () => {
          olderListeners.current.delete(oldestId);
          finish();
        },
      ));
      return;
    }
    try {
      const snapshot = await getDocs(page);
      snapshot.docs.forEach((d) => readOnce.current.add(d.id));
      accept(snapshot.docs, snapshot.metadata.fromCache);
      // The newest message's time comes from the server, so this device's clock doesn't matter.
      setState((s) => (s.epoch !== epoch || s.followSince !== null ? s : { ...s, followSince: s.messages.at(-1)?.createdAt ?? 0 }));
    } catch {
      // Scrolling again retries.
    } finally {
      finish();
    }
  }, [cid, oldestId, state.epoch]);

  // Pages read once have no listener of their own. One bounded listener for edits and one
  // for deletions keeps them honest, and neither exists until history is that long.
  const { followSince } = state;
  useEffect(() => {
    if (followSince === null) return;
    const stops = (['editedAt', 'deletedAt'] as const).map((field) => onSnapshot(
      query(messagesCol(cid), where(field, '>', Timestamp.fromMillis(followSince)), orderBy(field, 'desc'), limit(CHANGES_LIMIT)),
      (snapshot) => setState((s) => ({ ...s, messages: applyUpdates(s.messages, onlyHeld(s.messages, snapshot.docs.map(toMessage))) })),
      () => {},
    ));
    return () => stops.forEach((stop) => stop());
  }, [cid, followSince]);

  /** Re-reads one message that no listener covers, after this user changed it. */
  const refresh = useCallback(async (mid: string) => {
    if (!readOnce.current.has(mid)) return;
    try {
      const snapshot = await getDoc(doc(messagesCol(cid), mid));
      if (snapshot.exists()) setState((s) => ({ ...s, messages: applyUpdates(s.messages, [toMessage(snapshot)]) }));
    } catch {
      // The change is saved; this copy catches up when the chat is reopened.
    }
  }, [cid]);

  useEffect(() => onMessageWritten((conversationId, mid) => {
    if (conversationId === cid) void refresh(mid);
  }), [cid, refresh]);

  const hasMore = !state.exhausted && state.messages.length >= LIMITS.messagePage;
  return { ...state, hasMore, loadOlder, refresh };
}

/** Member roles for the open conversation only. */
export function useMembers(cid: string) {
  const [members, setMembers] = useState<Member[]>([]);
  useEffect(() => onSnapshot(membersCol(cid), (s) => setMembers(s.docs.map(toMember)), () => setMembers([])), [cid]);
  return members;
}

/** When the others last read this conversation, for people who share that. At most one record per member. */
export function useReceipts(cid: string, enabled: boolean) {
  const [receipts, setReceipts] = useState<Receipt[]>([]);
  useEffect(() => {
    if (!enabled) return;
    let stop = () => {};
    let closed = false;
    const listen = (retry: boolean) => {
      stop = onSnapshot(receiptsCol(cid), (s) => setReceipts(s.docs.map(toReceipt)), () => {
        setReceipts([]);
        // Just after turning receipts back on, the server may not have the new setting yet.
        if (retry) void waitForPendingWrites(firebase().db).then(() => { if (!closed) listen(false); }).catch(() => {});
      });
    };
    listen(true);
    return () => { closed = true; stop(); setReceipts([]); };
  }, [cid, enabled]);
  return receipts;
}

/**
 * The pinned messages themselves, read live so an edit or a deletion shows at once.
 * One bounded listener (at most LIMITS.pins messages), and none when nothing is pinned.
 */
export function usePinnedMessages(cid: string, messageIds: string[]) {
  const key = messageIds.join(',');
  const [found, setFound] = useState<{ key: string; messages: Message[] }>({ key: '', messages: [] });
  useEffect(() => {
    if (!key) return;
    return onSnapshot(
      query(messagesCol(cid), where(documentId(), 'in', key.split(','))),
      (snapshot) => setFound({ key, messages: snapshot.docs.map(toMessage) }),
      () => setFound({ key, messages: [] }),
    );
  }, [cid, key]);
  if (!key || found.key !== key) return [];
  // Pins are newest first; the query returns them in ID order.
  const order = new Map(messageIds.map((id, i) => [id, i]));
  return [...found.messages].sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0));
}
