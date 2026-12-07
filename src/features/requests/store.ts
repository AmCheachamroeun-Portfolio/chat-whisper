'use client';

import { collection, limit, onSnapshot, query, where } from 'firebase/firestore';
import { useEffect } from 'react';
import { create } from 'zustand';
import { useSession } from '@/features/auth/session';
import { loadDraft, saveDraft } from '@/features/chat/drafts';
import { directConversationId, LIMITS } from '@/lib/constants';
import { firebase } from '@/lib/firebase/client';
import { api, ClientError } from '@/services/api';
import { toast, toastError } from '@/stores/toast';
import type { ContactRequest } from '@/types/models';

/** Enough for any realistic backlog; answering requests brings further ones into view. */
const LIMIT = 100;

interface Requests {
  incoming: ContactRequest[];
  outgoing: ContactRequest[];
  loaded: boolean;
}

const empty: Requests = { incoming: [], outgoing: [], loaded: false };

export const useRequests = create<Requests>(() => empty);

/** One bounded listener covers both directions; the badge and every screen share it. */
export function useRequestSync(uid: string) {
  useEffect(() => {
    const stop = onSnapshot(
      query(collection(firebase().db, 'contactRequests'), where('participants', 'array-contains', uid), limit(LIMIT)),
      (snapshot) => {
        const all: ContactRequest[] = snapshot.docs.map((d) => {
          const data = d.data({ serverTimestamps: 'estimate' });
          return { from: data.from, to: data.to, note: data.note ?? '', createdAt: data.createdAt?.toMillis() ?? Date.now() };
        }).sort((a, b) => b.createdAt - a.createdAt);
        useRequests.setState({
          loaded: true,
          incoming: all.filter((r) => r.to === uid),
          outgoing: all.filter((r) => r.from === uid),
        });
      },
      () => useRequests.setState({ loaded: true }),
    );
    return () => { stop(); useRequests.setState(empty); useRequestDialog.setState({ userId: null }); };
  }, [uid]);
}

/** Who the "send a request" dialog is open for, if anyone. */
export const useRequestDialog = create<{ userId: string | null }>(() => ({ userId: null }));
export const openRequestDialog = (userId: string) => useRequestDialog.setState({ userId });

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

export async function sendContactRequest(userId: string, note: string): Promise<boolean> {
  const result = await requestAction<{ status: 'sent' | 'connected' }>('send', userId, note);
  if (!result) return false;
  if (result.status === 'sent') toast('Request sent');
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
