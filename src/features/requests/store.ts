'use client';

import { collection, limit, onSnapshot, query, where } from 'firebase/firestore';
import { useEffect } from 'react';
import { create } from 'zustand';
import { useSession } from '@/features/auth/session';
import { loadDraft, saveDraft } from '@/features/chat/drafts';
import { directConversationId, LIMITS } from '@/lib/constants';
import { firebase } from '@/lib/firebase/client';
import { clearListenerFailure, reportListenerFailure } from '@/lib/firebase/listener-errors';
import { api, ClientError } from '@/services/api';
import { toast, toastError } from '@/stores/toast';
import type { ContactRequest } from '@/types/models';

/** Enough for any realistic backlog; answering requests brings further ones into view. */
const LIMIT = 100;

interface Requests {
  incoming: ContactRequest[];
  outgoing: ContactRequest[];
  loaded: boolean;
  /** The list could not be read, so an empty list does not mean there are no requests. */
  failed: boolean;
}

const empty: Requests = { incoming: [], outgoing: [], loaded: false, failed: false };

export const useRequests = create<Requests>(() => empty);

/** One bounded listener covers both directions; the badge and every screen share it. */
export function listenToRequests(uid: string): () => void {
  return onSnapshot(
    query(collection(firebase().db, 'contactRequests'), where('participants', 'array-contains', uid), limit(LIMIT)),
    (snapshot) => {
      const all: ContactRequest[] = snapshot.docs.map((d) => {
        const data = d.data({ serverTimestamps: 'estimate' });
        return { from: data.from, to: data.to, note: data.note ?? '', createdAt: data.createdAt?.toMillis() ?? Date.now() };
      }).sort((a, b) => b.createdAt - a.createdAt);
      clearListenerFailure('contact requests');
      useRequests.setState({
        loaded: true,
        failed: false,
        incoming: all.filter((r) => r.to === uid),
        outgoing: all.filter((r) => r.from === uid),
      });
    },
    (error) => {
      reportListenerFailure('contact requests', error);
      useRequests.setState({ loaded: true, failed: true });
    },
  );
}

export function useRequestSync(uid: string) {
  useEffect(() => {
    const stop = listenToRequests(uid);
    return () => { stop(); useRequests.setState(empty); useRequestDialog.setState({ userId: null, required: false }); };
  }, [uid]);
}

/** Who the "send a request" dialog is open for, if anyone, and whether they require one before a chat. */
export const useRequestDialog = create<{ userId: string | null; required: boolean }>(() => ({ userId: null, required: false }));
export const openRequestDialog = (userId: string, required = false) => useRequestDialog.setState({ userId, required });

type Action = 'send' | 'accept' | 'decline' | 'cancel';

const FAILED: Record<Action, string> = {
  send: "Couldn't send that request.",
  accept: "Couldn't accept that request.",
  decline: "Couldn't decline that request.",
  cancel: "Couldn't cancel that request.",
};

/** Resolves to the server's answer, or null after telling the person what went wrong. */
export async function requestAction<T = { ok: true }>(action: Action, userId: string, note?: string): Promise<T | null> {
  try {
    return await api<T>('/api/requests', { body: { action, userId, ...(note === undefined ? {} : { note }) } });
  } catch (error) {
    toastError(error instanceof ClientError ? error : null, FAILED[action]);
    return null;
  }
}

export async function cancelContactRequest(userId: string): Promise<boolean> {
  const result = await requestAction('cancel', userId);
  if (result) toast('Request cancelled');
  return !!result;
}

export async function sendContactRequest(userId: string, note: string): Promise<boolean> {
  const result = await requestAction<{ status: 'sent' | 'connected' }>('send', userId, note);
  if (!result) return false;
  if (result.status === 'sent') toast('Request sent. They’ve been notified.');
  else if (note && await keepAsDraft(userId, note)) toast('You’re now connected. Your message is saved as a draft in your chat with them.');
  else toast('You’re now connected');
  return true;
}

/** When no request was needed, nothing carries the note. It waits as a draft instead of being lost. */
async function keepAsDraft(userId: string, note: string): Promise<boolean> {
  const uid = useSession.getState().uid;
  if (!uid) return false;
  const cid = directConversationId(uid, userId);
  const typed = (await loadDraft(cid)).trim();
  saveDraft(cid, (typed ? `${typed}\n${note}` : note).slice(0, LIMITS.messageLength));
  return true;
}
