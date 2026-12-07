'use client';

import { collection, limit, onSnapshot, orderBy, query, where } from 'firebase/firestore';
import { useEffect, useMemo, useRef, useState } from 'react';
import { create } from 'zustand';
import { conversationDoc, conversationsCol, migrateReadState, readStatesCol, toConversation } from '@/features/chat/repository';
import { unreadCount, type ListEntry } from '@/features/chat/model';
import { displayNameOf, useProfiles } from '@/features/profile/profiles';
import { useUid } from '@/features/auth/session';
import { LIMITS } from '@/lib/constants';
import { firebase } from '@/lib/firebase/client';
import { clearListenerFailure, reportListenerFailure, resetListenerFailures } from '@/lib/firebase/listener-errors';
import type { Conversation, ConversationState, ReadState } from '@/types/models';

const EMPTY_STATE: ConversationState = { pinned: false, muted: false, archived: false, markedUnread: false };

interface Workspace {
  conversations: Conversation[];
  states: Record<string, ConversationState>;
  /** This person's own read positions, from their private records. */
  reads: Record<string, ReadState>;
  /** True once the server has answered, so a missing record means "not migrated yet". */
  readsSynced: boolean;
  /** True when the server refused or could not answer the read-position query, so no position will ever arrive. */
  readsFailed: boolean;
  loaded: boolean;
  /** True once the server (not just the offline cache) has answered. */
  synced: boolean;
  error: boolean;
  pageSize: number;
  /** Conversations followed one by one because the loaded page doesn't include them. */
  extras: Record<string, Conversation>;
  /** Followed conversations that turned out not to exist, or not to be ours. */
  missing: Record<string, true>;
  openId: string | null;
}

const initial: Workspace = {
  conversations: [], states: {}, reads: {}, readsSynced: false, readsFailed: false, loaded: false, synced: false, error: false,
  pageSize: LIMITS.conversationPage, extras: {}, missing: {}, openId: null,
};

export const useWorkspace = create<Workspace>(() => initial);

/** The loaded page plus any pinned or open conversation that falls outside it. */
export function allConversations({ conversations, extras }: Pick<Workspace, 'conversations' | 'extras'>) {
  const listed = new Set(conversations.map((c) => c.id));
  return [...conversations, ...Object.values(extras).filter((c) => !listed.has(c.id))];
}

/** IDs that need their own listener. */
export function extraIds({ conversations, states, openId, synced }: Pick<Workspace, 'conversations' | 'states' | 'openId' | 'synced'>) {
  if (!synced) return [];
  const listed = new Set(conversations.map((c) => c.id));
  const pinned = Object.keys(states).filter((id) => states[id]!.pinned && !listed.has(id)).sort()
    // Pinned conversations outside the page get a listener each.
    .slice(0, LIMITS.pinnedChats);
  return [...new Set([...pinned, ...(openId && !listed.has(openId) ? [openId] : [])])];
}

/** True or false once this person's position is known; undefined while it is not. */
export const isCaughtUp = (cid: string): boolean | undefined => {
  const { reads, ...rest } = useWorkspace.getState();
  const conversation = allConversations(rest).find((c) => c.id === cid);
  const position = reads[cid];
  if (!conversation || !position) return undefined;
  return position.readCount >= conversation.messageCount;
};

/** Says why a conversation can't be pinned, or null when it can. */
export function pinRefusal(): string | null {
  const pinned = Object.values(useWorkspace.getState().states).filter((s) => s.pinned).length;
  return pinned < LIMITS.pinnedChats ? null : `You can pin up to ${LIMITS.pinnedChats} conversations. Unpin one first.`;
}

export const loadMoreConversations = () =>
  useWorkspace.setState((s) => ({ pageSize: s.pageSize + LIMITS.conversationPage }));

const without = <T,>(record: Record<string, T>, key: string): Record<string, T> =>
  Object.fromEntries(Object.entries(record).filter(([id]) => id !== key));

/** One small listener for each conversation the page doesn't include. */
function useExtraConversations(uid: string) {
  const key = useWorkspace((s) => extraIds(s).join(','));
  const listeners = useRef(new Map<string, () => void>());

  useEffect(() => {
    const active = listeners.current;
    const wanted = new Set(key ? key.split(',') : []);
    for (const [id, stop] of active) {
      if (wanted.has(id)) continue;
      stop();
      active.delete(id);
      useWorkspace.setState((s) => ({ extras: without(s.extras, id) }));
    }
    for (const id of wanted) {
      if (active.has(id)) continue;
      const gone = () => useWorkspace.setState((s) => ({
        extras: without(s.extras, id), missing: { ...s.missing, [id]: true },
      }));
      useWorkspace.setState((s) => ({ missing: without(s.missing, id) }));
      active.set(id, onSnapshot(
        conversationDoc(id),
        { includeMetadataChanges: true },
        (snapshot) => {
          if (snapshot.exists() && snapshot.data().memberIds?.includes(uid)) {
            useWorkspace.setState((s) => ({
              extras: { ...s.extras, [id]: toConversation(snapshot) }, missing: without(s.missing, id),
            }));
          } else if (!snapshot.metadata.fromCache) gone();
        },
        gone,
      ));
    }
  }, [key, uid]);

  useEffect(() => {
    const active = listeners.current;
    return () => {
      active.forEach((stop) => stop());
      active.clear();
    };
  }, [uid]);
}

/**
 * This person's own read positions. If the query is refused (for example by security rules
 * that have not been deployed yet), that is recorded and logged instead of leaving screens
 * waiting for a position that cannot arrive.
 */
export function listenToReadStates(uid: string): () => void {
  return onSnapshot(
    query(readStatesCol(uid), limit(500)),
    (snapshot) => {
      useWorkspace.setState((s) => ({
        reads: Object.fromEntries(snapshot.docs.map((d) => [d.id, {
          readCount: d.data().readCount ?? 0,
          lastReadAt: d.data({ serverTimestamps: 'estimate' }).lastReadAt?.toMillis?.() ?? 0,
        }])),
        readsSynced: s.readsSynced || !snapshot.metadata.fromCache,
        readsFailed: false,
      }));
      clearListenerFailure('read positions');
    },
    (error) => {
      reportListenerFailure('read positions', error);
      useWorkspace.setState({ readsFailed: true });
    },
  );
}

/**
 * Three listeners power the list: conversation summaries, this user's preferences
 * and this user's read positions, plus one per pinned or open conversation outside
 * the loaded page. No message listeners are attached here.
 */
export function useWorkspaceSync(uid: string) {
  const pageSize = useWorkspace((s) => s.pageSize);
  useExtraConversations(uid);
  useReadStateMigration(uid);

  useEffect(() => {
    const failed = (error: unknown) => {
      reportListenerFailure('your chats', error);
      useWorkspace.setState({ error: true, loaded: true });
    };
    return onSnapshot(
      query(conversationsCol(), where('memberIds', 'array-contains', uid), orderBy('lastActivityAt', 'desc'), limit(pageSize)),
      { includeMetadataChanges: true },
      (snapshot) => {
        clearListenerFailure('your chats');
        useWorkspace.setState((s) => ({
          conversations: snapshot.docs.map(toConversation),
          loaded: s.loaded || !snapshot.metadata.fromCache || !snapshot.empty || !navigator.onLine,
          synced: s.synced || !snapshot.metadata.fromCache,
          error: false,
        }));
      },
      failed,
    );
  }, [uid, pageSize]);

  useEffect(() => {
    const { db } = firebase();
    const stops = [
      onSnapshot(collection(db, 'users', uid, 'conversationStates'), (snapshot) => {
        useWorkspace.setState({
          states: Object.fromEntries(snapshot.docs.map((d) => {
            const data = d.data({ serverTimestamps: 'estimate' });
            return [d.id, { ...EMPTY_STATE, ...data, clearedAt: data.clearedAt?.toMillis?.() ?? null }];
          })),
        });
      }, (error) => { reportListenerFailure('chat settings', error); }),
      listenToReadStates(uid),
    ];
    return () => { stops.forEach((s) => s()); useWorkspace.setState(initial); resetListenerFailures(); };
  }, [uid]);
}

/** Moves old read positions into the private records, once per conversation. */
function useReadStateMigration(uid: string) {
  const pending = useWorkspace((s) => {
    if (!s.readsSynced || !s.synced) return '';
    return allConversations(s).filter((c) => !s.reads[c.id] && !c.hasPendingWrites).map((c) => `${c.id}:${c.messageCount}`).sort().join(',');
  });
  useEffect(() => {
    for (const item of pending ? pending.split(',') : []) {
      const [id, count] = item.split(':');
      void migrateReadState(uid, { id: id!, messageCount: Number(count) });
    }
  }, [pending, uid]);
}

export const peerOf = (conversation: Conversation, uid: string): string | null =>
  conversation.type === 'direct' ? (conversation.participants.find((id) => id !== uid) ?? null) : null;

export interface Entry extends ListEntry {
  peerId: string | null;
  avatarUrl: string | null;
}

/** Re-renders when the next temporary mute runs out. */
function useMuteClock(states: Record<string, ConversationState>) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const ends = Object.values(states).map((s) => s.mutedUntil ?? 0).filter((t) => t > now);
    if (!ends.length) return;
    const timer = setTimeout(() => setNow(Date.now()), Math.min(Math.max(0, Math.min(...ends) - Date.now()) + 50, 2 ** 31 - 1));
    return () => clearTimeout(timer);
  }, [states, now]);
  return now;
}

/** One conversation as this person should see it: temporary mutes applied, removed history left out. */
export function asSeenBy(conversation: Conversation, raw: ConversationState, unread: number, now: number) {
  const state: ConversationState = { ...raw, muted: raw.muted || (raw.mutedUntil ?? 0) > now };
  const cleared = !!raw.clearedAt && conversation.lastActivityAt <= raw.clearedAt;
  const hidden = !!conversation.lastMessage && (cleared || !!raw.hidden?.includes(conversation.lastMessage.id));
  return {
    state,
    conversation: hidden ? { ...conversation, lastMessage: null } : conversation,
    unread: cleared ? 0 : unread,
  };
}

export function useEntries(): Entry[] {
  const uid = useUid();
  const { conversations, extras, states, reads, openId } = useWorkspace();
  const visible = useMemo(
    // An empty direct chat someone else opened stays hidden until they write.
    () => allConversations({ conversations, extras })
      .filter((c) => c.type === 'group' || c.messageCount > 0 || c.createdBy === uid || c.id === openId),
    [conversations, extras, openId, uid],
  );
  const profiles = useProfiles(visible.flatMap((c) => peerOf(c, uid) ?? []));
  const now = useMuteClock(states);
  return useMemo(
    () => visible.map((conversation) => {
      const peerId = peerOf(conversation, uid);
      const profile = peerId ? profiles[peerId] : undefined;
      return {
        peerId,
        title: peerId ? displayNameOf(profile) : conversation.name,
        avatarUrl: peerId ? (profile?.avatarUrl ?? null) : conversation.avatarUrl,
        ...asSeenBy(
          conversation, states[conversation.id] ?? EMPTY_STATE,
          unreadCount(conversation, reads[conversation.id]?.readCount, uid), now,
        ),
      };
    }),
    [visible, states, reads, profiles, uid, now],
  );
}
