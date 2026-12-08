'use client';

import { collection, deleteDoc, doc, limit, onSnapshot, orderBy, query, writeBatch } from 'firebase/firestore';
import { useEffect } from 'react';
import { create } from 'zustand';
import { firebase } from '@/lib/firebase/client';
import { clearListenerFailure, reportListenerFailure } from '@/lib/firebase/listener-errors';
import { toastError } from '@/stores/toast';
import type { AppNotification } from '@/types/models';

const PAGE = 30;

export const useNotifications = create<{ items: AppNotification[]; loaded: boolean; failed: boolean }>(() => ({ items: [], loaded: false, failed: false }));

const col = (uid: string) => collection(firebase().db, 'users', uid, 'notifications');

/** One bounded listener, shared by the badge and the notifications page. */
export function listenToNotifications(uid: string): () => void {
  return onSnapshot(
    query(col(uid), orderBy('createdAt', 'desc'), limit(PAGE)),
    (snapshot) => {
      clearListenerFailure('notifications');
      useNotifications.setState({
        loaded: true,
        failed: false,
        items: snapshot.docs.map((d) => {
          const data = d.data({ serverTimestamps: 'estimate' });
          return {
            id: d.id, type: data.type, conversationId: data.conversationId, conversationName: data.conversationName,
            actorId: data.actorId, read: data.read === true, createdAt: data.createdAt?.toMillis() ?? Date.now(),
            ...(data.outcome ? { outcome: data.outcome } : {}),
          };
        }),
      });
    },
    (error) => {
      reportListenerFailure('notifications', error);
      useNotifications.setState({ loaded: true, failed: true });
    },
  );
}

export function useNotificationSync(uid: string) {
  useEffect(() => {
    const stop = listenToNotifications(uid);
    return () => { stop(); useNotifications.setState({ items: [], loaded: false, failed: false }); };
  }, [uid]);
}

export function markNotificationsRead(uid: string, ids: string[]) {
  if (!ids.length) return;
  const batch = writeBatch(firebase().db);
  ids.forEach((id) => batch.update(doc(col(uid), id), { read: true }));
  batch.commit().catch(() => toastError(null, "Couldn't update notifications."));
}

export const removeNotification = (uid: string, id: string) =>
  deleteDoc(doc(col(uid), id)).catch(() => toastError(null, "Couldn't remove that notification."));
