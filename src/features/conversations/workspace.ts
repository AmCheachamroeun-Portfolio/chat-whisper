'use client';

import { collection, collectionGroup, limit, onSnapshot, orderBy, query, where } from 'firebase/firestore';
import { useEffect, useMemo } from 'react';
import { create } from 'zustand';
import { toConversation, conversationsCol } from '@/features/chat/repository';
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
}

const initial: Workspace = {
  conversations: [], states: {}, readCounts: {}, loaded: false, synced: false, error: false,
  pageSize: LIMITS.conversationPage,
};

export const useWorkspace = create<Workspace>(() => initial);

export const isCaughtUp = (cid: string) => {
  const { conversations, readCounts } = useWorkspace.getState();
  const conversation = conversations.find((c) => c.id === cid);
  return !!conversation && (readCounts[cid] ?? 0) >= conversation.messageCount;
};

export const loadMoreConversations = () =>
  useWorkspace.setState((s) => ({ pageSize: s.pageSize + LIMITS.conversationPage }));

/**
 * Three listeners power the whole list: conversation summaries, this user's
 * preferences and this user's read positions. No message listeners are attached here.
 */
export function useWorkspaceSync(uid: string) {
  const pageSize = useWorkspace((s) => s.pageSize);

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
  const { conversations, states, readCounts } = useWorkspace();
  const visible = useMemo(
    // An empty direct chat someone else opened stays hidden until they write.
    () => conversations.filter((c) => c.type === 'group' || c.messageCount > 0 || c.createdBy === uid),
    [conversations, uid],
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
