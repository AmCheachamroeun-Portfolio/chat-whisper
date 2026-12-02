'use client';

import { collection, collectionGroup, limit, onSnapshot, orderBy, query, where } from 'firebase/firestore';
import { useEffect, useMemo, useRef } from 'react';
import { create } from 'zustand';
import { conversationDoc, conversationsCol, toConversation } from '@/features/chat/repository';
import { unreadCount, type ListEntry } from '@/features/chat/model';
import { displayNameOf, useProfiles } from '@/features/profile/profiles';
import { useUid } from '@/features/auth/session';
import { LIMITS } from '@/lib/constants';
import { firebase } from '@/lib/firebase/client';
import type { Conversation, ConversationState } from '@/types/models';

const EMPTY_STATE: ConversationState = { pinned: false, muted: false, archived: false, markedUnread: false };

interface Workspace {
  conversations: Conversation[];
  states: Record<string, ConversationState>;
  readCounts: Record<string, number>;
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

/** Pinned conversations outside the page get their own listener, up to this many. */
const MAX_PINNED_LISTENERS = 20;

const initial: Workspace = {
  conversations: [], states: {}, readCounts: {}, loaded: false, synced: false, error: false,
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
    .slice(0, MAX_PINNED_LISTENERS);
  return [...new Set([...pinned, ...(openId && !listed.has(openId) ? [openId] : [])])];
}

export const isCaughtUp = (cid: string) => {
  const { readCounts, ...rest } = useWorkspace.getState();
  const conversation = allConversations(rest).find((c) => c.id === cid);
  return !!conversation && (readCounts[cid] ?? 0) >= conversation.messageCount;
};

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
 * Three listeners power the list: conversation summaries, this user's preferences
 * and this user's read positions, plus one per pinned or open conversation outside
 * the loaded page. No message listeners are attached here.
 */
export function useWorkspaceSync(uid: string) {
  const pageSize = useWorkspace((s) => s.pageSize);
  useExtraConversations(uid);

  useEffect(() => {
    const failed = () => useWorkspace.setState({ error: true, loaded: true });
    return onSnapshot(
      query(conversationsCol(), where('memberIds', 'array-contains', uid), orderBy('lastActivityAt', 'desc'), limit(pageSize)),
      { includeMetadataChanges: true },
      (snapshot) => useWorkspace.setState((s) => ({
        conversations: snapshot.docs.map(toConversation),
        loaded: s.loaded || !snapshot.metadata.fromCache || !snapshot.empty || !navigator.onLine,
        synced: s.synced || !snapshot.metadata.fromCache,
        error: false,
      })),
      failed,
    );
  }, [uid, pageSize]);

  useEffect(() => {
    const { db } = firebase();
    const stops = [
      onSnapshot(collection(db, 'users', uid, 'conversationStates'), (snapshot) => {
        useWorkspace.setState({
          states: Object.fromEntries(snapshot.docs.map((d) => [d.id, { ...EMPTY_STATE, ...d.data() }])),
        });
      }, () => {}),
      onSnapshot(query(collectionGroup(db, 'members'), where('uid', '==', uid), limit(500)), (snapshot) => {
        useWorkspace.setState({
          readCounts: Object.fromEntries(snapshot.docs.map((d) => [d.ref.parent.parent!.id, d.data().readCount ?? 0])),
        });
      }, () => {}),
    ];
    return () => { stops.forEach((s) => s()); useWorkspace.setState(initial); };
  }, [uid]);
}

export const peerOf = (conversation: Conversation, uid: string): string | null =>
  conversation.type === 'direct' ? (conversation.participants.find((id) => id !== uid) ?? null) : null;

export interface Entry extends ListEntry {
  peerId: string | null;
  avatarUrl: string | null;
}

export function useEntries(): Entry[] {
  const uid = useUid();
  const { conversations, extras, states, readCounts, openId } = useWorkspace();
  const visible = useMemo(
    // An empty direct chat someone else opened stays hidden until they write.
    () => allConversations({ conversations, extras })
      .filter((c) => c.type === 'group' || c.messageCount > 0 || c.createdBy === uid || c.id === openId),
    [conversations, extras, openId, uid],
  );
  const profiles = useProfiles(visible.flatMap((c) => peerOf(c, uid) ?? []));
  return useMemo(
    () => visible.map((conversation) => {
      const peerId = peerOf(conversation, uid);
      const profile = peerId ? profiles[peerId] : undefined;
      return {
        conversation,
        peerId,
        title: peerId ? displayNameOf(profile) : conversation.name,
        avatarUrl: peerId ? (profile?.avatarUrl ?? null) : conversation.avatarUrl,
        state: states[conversation.id] ?? EMPTY_STATE,
        unread: unreadCount(conversation, readCounts[conversation.id], uid),
      };
    }),
    [visible, states, readCounts, profiles, uid],
  );
}
