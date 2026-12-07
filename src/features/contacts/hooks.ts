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

function useIdSet(name: 'contacts' | 'blockedUsers') {
  const uid = useUid();
  const [ids, setIds] = useState<string[] | null>(null);
  useEffect(
    () => onSnapshot(collection(firebase().db, 'users', uid, name), (s) => setIds(s.docs.map((d) => d.id)), (error) => { reportListenerFailure(name === 'contacts' ? 'your contacts' : 'your blocked list', error); setIds([]); }),
    [uid, name],
  );
  return ids;
}

export const useContacts = () => useIdSet('contacts');
export const useBlocked = () => useIdSet('blockedUsers');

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
        if (e instanceof ClientError && e.code === 'request_required') openRequestDialog(peerId);
        else toastError(e);
      }
      finally { setOpening(null); }
    }, [router]),
    addContact: (id: string) =>
      setDoc(contact(id), { addedAt: serverTimestamp() }).then(() => toast('Added to contacts')).catch((e) => toastError(e, "Couldn't add that contact.")),
    removeContact: (id: string) =>
      deleteDoc(contact(id)).then(() => toast('Removed from contacts')).catch((e) => toastError(e)),
    setBlocked: (userId: string, blocked: boolean) =>
      api('/api/blocks', { body: { userId, blocked } }).then(() => toast(blocked ? 'Blocked' : 'Unblocked')).catch((e) => toastError(e)),
  };
}
