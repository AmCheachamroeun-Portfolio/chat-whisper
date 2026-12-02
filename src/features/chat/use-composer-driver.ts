'use client';

import { useCallback, useMemo } from 'react';
import { useSession } from '@/features/auth/session';
import { uploadMedia } from '@/features/media/upload';
import { useTypingSignal } from '@/features/presence/typing';
import type { Conversation } from '@/types/models';
import type { ComposerDriver } from './composer-driver';
import { loadDraft, saveDraft } from './drafts';
import { enqueue } from './outbox';
import { editMessage, newMessageId } from './repository';

/** The signed-in app's composer: device drafts, typing signals, uploads and the outbox. */
export function useComposerDriver(conversation: Conversation): ComposerDriver {
  const cid = conversation.id;
  const uid = useSession((s) => s.uid!);
  const enterToSend = useSession((s) => s.preferences.enterToSend);
  const { signal, stop } = useTypingSignal(cid, uid, !conversation.locked);
  const load = useCallback(() => loadDraft(cid), [cid]);
  const save = useCallback((text: string) => saveDraft(cid, text), [cid]);

  return useMemo(() => ({
    enterToSend,
    loadDraft: load,
    saveDraft: save,
    typing: { signal, stop },
    upload: (item, options) => uploadMedia({ ...item, ...options, purpose: 'attachment', conversationId: cid }),
    send: (message) => enqueue({ ...message, id: newMessageId(cid), conversationId: cid }),
    edit: (message, text) => editMessage(conversation, message, text),
  }), [enterToSend, load, save, signal, stop, cid, conversation]);
}
