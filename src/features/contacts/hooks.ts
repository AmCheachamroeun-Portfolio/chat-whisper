'use client';

import { collection, deleteDoc, doc, onSnapshot, serverTimestamp, setDoc } from 'firebase/firestore';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { useUid } from '@/features/auth/session';
import { openRequestDialog } from '@/features/requests/store';
import { firebase } from '@/lib/firebase/client';
import { reportListenerFailure } from '@/lib/firebase/listener-errors';
import { api, ClientError } from '@/services/api';
import { toast, toastError } from '@/stores/toast';

/** One live read of a private list. `connected` are the contacts made by an accepted request. */
function useIdList(name: 'contacts' | 'blockedUsers') {
  const uid = useUid();
  const [list, setList] = useState<{ ids: string[]; connected: string[] } | null>(null);
  useEffect(
    () => onSnapshot(
      collection(firebase().db, 'users', uid, name),
      (s) => setList({ ids: s.docs.map((d) => d.id), connected: s.docs.filter((d) => d.data().connected === true).map((d) => d.id) }),
      (error) => { reportListenerFailure(name === 'contacts' ? 'your contacts' : 'your blocked list', error); setList({ ids: [], connected: [] }); },
    ),
    [uid, name],
  );
  return list;
}

export const useContacts = () => useIdList('contacts')?.ids ?? null;
export const useBlocked = () => useIdList('blockedUsers')?.ids ?? null;

/** Contacts together with which of them are connected, from a single listener. */
export function useContactBook() {
  const list = useIdList('contacts');
  return { ids: list?.ids ?? null, connected: list?.connected ?? [] };
}

export function usePersonActions() {
  const uid = useUid();
  const router = useRouter();
  const [opening, setOpening] = useState<string | null>(null);
  const contact = (id: string) => doc(firebase().db, 'users', uid, 'contacts', id);

  return {
    opening,
    message: useCallback(async (peerId: string) => {
      setOpening(peerId);
      try {
        const { conversationId } = await api<{ conversationId: string }>('/api/conversations/direct', { body: { peerId } });
        router.push(`/chats/${conversationId}`);
      } catch (e) {
        if (e instanceof ClientError && e.code === 'request_required') openRequestDialog(peerId, true);
        else toastError(e);
      }
      finally { setOpening(null); }
    }, [router]),
    addContact: (id: string) =>
      setDoc(contact(id), { addedAt: serverTimestamp() }).then(() => toast('Saved to your contacts. They aren’t notified.')).catch((e) => toastError(e, "Couldn't add that contact.")),
    removeContact: (id: string) =>
      deleteDoc(contact(id)).then(() => toast('Removed from your contacts')).catch((e) => toastError(e)),
    setBlocked: (userId: string, blocked: boolean) =>
      api('/api/blocks', { body: { userId, blocked } }).then(() => toast(blocked ? 'Blocked' : 'Unblocked')).catch((e) => toastError(e)),
  };
}
