'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useState } from 'react';
import { useUid } from '@/features/auth/session';
import { savedConversationId } from '@/lib/constants';
import { api } from '@/services/api';
import { toastError } from '@/stores/toast';
import { useWorkspace } from './workspace';

/** Creates "Saved Messages" if it does not exist yet. Safe to call again. */
export const ensureSavedMessages = () => api<{ conversationId: string }>('/api/conversations/saved', { method: 'POST' });

/** Whether this account has opened Saved Messages already, and a way to open it. */
export function useSavedMessages() {
  const uid = useUid();
  const router = useRouter();
  const id = savedConversationId(uid);
  const exists = useWorkspace((s) => s.conversations.some((c) => c.id === id) || !!s.extras[id]);
  const [opening, setOpening] = useState(false);
  const open = useCallback(async () => {
    setOpening(true);
    try {
      const { conversationId } = await ensureSavedMessages();
      router.push(`/chats/${conversationId}`);
    } catch (e) { toastError(e); }
    finally { setOpening(false); }
  }, [router]);
  return { id, exists, opening, open };
}
