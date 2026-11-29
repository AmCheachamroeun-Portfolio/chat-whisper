'use client';

import { collection, deleteDoc, doc, limit, onSnapshot, orderBy, query, writeBatch } from 'firebase/firestore';
import { useEffect } from 'react';
import { create } from 'zustand';
import { firebase } from '@/lib/firebase/client';
import { toastError } from '@/stores/toast';
import type { AppNotification } from '@/types/models';

const PAGE = 30;

export const useNotifications = create<{ items: AppNotification[]; loaded: boolean }>(() => ({ items: [], loaded: false }));

const col = (uid: string) => collection(firebase().db, 'users', uid, 'notifications');

/** One bounded listener, shared by the badge and the notifications page. */
export function useNotificationSync(uid: string) {
  useEffect(() => {
    const stop = onSnapshot(
      query(col(uid), orderBy('createdAt', 'desc'), limit(PAGE)),
      (snapshot) => useNotifications.setState({
        loaded: true,
        items: snapshot.docs.map((d) => {
          const data = d.data({ serverTimestamps: 'estimate' });
          return {
            id: d.id, type: data.type, conversationId: data.conversationId, conversationName: data.conversationName,
            actorId: data.actorId, read: data.read === true, createdAt: data.createdAt?.toMillis() ?? Date.now(),
          };
        }),
      }),
      () => useNotifications.setState({ loaded: true }),
    );
    return () => { stop(); useNotifications.setState({ items: [], loaded: false }); };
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
