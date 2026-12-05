'use client';

import { useCallback, useMemo } from 'react';
import { useSession } from '@/features/auth/session';
import { uploadMedia } from '@/features/media/upload';
import { useTypingSignal } from '@/features/presence/typing';
import { toast } from '@/stores/toast';
import type { Conversation } from '@/types/models';
import type { ComposerDriver } from './composer-driver';
import { loadDraft, saveDraft } from './drafts';
import { enqueue, localStore } from './outbox';
import { editMessage, newMessageId } from './repository';

/** Changes run one after another, so removing a file can't be overtaken by saving it. */
let fileWrites: Promise<unknown> = Promise.resolve();

function keptFileFor(cid: string): NonNullable<ComposerDriver['keptFile']> {
  return {
    load: () => fileWrites.then(() => localStore()).then((s) => s.getFile(cid)).catch(() => null),
    keep: (item) => {
      // Bound now, so a late write can only reach the account that picked the file.
      const target = localStore();
      fileWrites = fileWrites.then(() => target).then(async (s) => {
        if (!item) return s.removeFile(cid);
        // Without device storage at all, Settings already says nothing is kept.
        if (!(await s.keepFile({ conversationId: cid, ...item })) && s.persistent) {
          toast('This file couldn’t be saved on this device. Send it before leaving the chat.');
        }
      }).catch(() => {});
    },
  };
}

/** The signed-in app's composer: device drafts, typing signals, uploads and the outbox. */
export function useComposerDriver(conversation: Conversation): ComposerDriver {
  const cid = conversation.id;
  const uid = useSession((s) => s.uid!);
  const enterToSend = useSession((s) => s.preferences.enterToSend);
  const showTyping = useSession((s) => s.preferences.showTyping);
  const { signal, stop } = useTypingSignal(cid, uid, !conversation.locked && showTyping);
  const load = useCallback(() => loadDraft(cid), [cid]);
  const save = useCallback((text: string) => saveDraft(cid, text), [cid]);
  const keptFile = useMemo(() => keptFileFor(cid), [cid]);

  return useMemo(() => ({
    enterToSend,
    loadDraft: load,
    saveDraft: save,
    keptFile,
    typing: { signal, stop },
    upload: (item, options) => uploadMedia({ ...item, ...options, purpose: 'attachment', conversationId: cid }),
    send: (message) => enqueue({ ...message, id: newMessageId(cid), conversationId: cid }),
    edit: (message, text) => editMessage(conversation, message, text),
  }), [enterToSend, load, save, keptFile, signal, stop, cid, conversation]);
}
