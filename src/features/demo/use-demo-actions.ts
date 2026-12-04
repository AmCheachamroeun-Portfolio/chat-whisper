'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import type { OutgoingMessage, UploadItem } from '@/features/chat/composer-driver';
import type { MediaSource } from '@/features/media/media-context';
import type { Attachment, Message } from '@/types/models';
import {
  appendMessage, changeMessage, changeState, DEMO_FILES, DEMO_UID, deleted, demoMessage, forwardedCopy, hideMessage, pinMessage,
  reacted, REPLIES, updateChat, type DemoChat,
} from './model';

export type DemoActions = ReturnType<typeof useDemoActions>;

const pause = (ms: number, signal: AbortSignal) => new Promise<void>((resolve, reject) => {
  const cancelled = () => reject(new DOMException('Upload cancelled', 'AbortError'));
  if (signal.aborted) return cancelled();
  const timer = setTimeout(resolve, ms);
  signal.addEventListener('abort', () => { clearTimeout(timer); cancelled(); }, { once: true });
});

/** Stands in for the server: delivery, read receipts, typing and replies all happen on timers. */
export function useDemoActions(setChats: Dispatch<SetStateAction<DemoChat[]>>, openId: string | null) {
  const [typingIn, setTypingIn] = useState<string | null>(null);
  const [drafts] = useState(() => new Map<string, string>());
  const [files] = useState(() => new Map<string, string>());
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>());
  const open = useRef(openId);
  const counter = useRef(0);

  useEffect(() => { open.current = openId; }, [openId]);

  // Opening a conversation reads it.
  const read = useCallback((id: string) => {
    setChats((all) => updateChat(all, id, (c) => ({
      ...c, unread: 0, state: { ...c.state, markedUnread: false },
      reads: c.reads.map((r) => (r.uid === DEMO_UID ? { ...r, lastReadAt: Date.now() } : r)),
    })));
  }, [setChats]);

  useEffect(() => {
    const pending = timers.current;
    return () => {
      pending.forEach(clearTimeout);
      pending.clear();
      files.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [files]);

  const later = useCallback((ms: number, work: () => void) => {
    const timer = setTimeout(() => { timers.current.delete(timer); work(); }, ms);
    timers.current.add(timer);
  }, []);

  const send = useCallback(async (chat: DemoChat, message: OutgoingMessage) => {
    const cid = chat.conversation.id;
    const n = ++counter.current;
    const id = `local-${n}`;
    setChats((all) => appendMessage(all, cid, demoMessage(id, DEMO_UID, message.text, Date.now(), { ...message, pending: true })));
    later(450, () => setChats((all) => changeMessage(all, cid, id, (m) => ({ ...m, pending: false }))));
    later(1100, () => setChats((all) => updateChat(all, cid, (c) => ({ ...c, reads: c.reads.map((r) => (r.uid === DEMO_UID ? r : { ...r, lastReadAt: Date.now() })) }))));
    const others = chat.members.filter((m) => m.uid !== DEMO_UID);
    if (!others.length) return; // Saved Messages: nobody answers
    const replier = others[n % others.length]!.uid;
    later(1500, () => setTypingIn(cid));
    later(3600, () => {
      setTypingIn((current) => (current === cid ? null : current));
      setChats((all) => appendMessage(all, cid, demoMessage(`reply-${n}`, replier, REPLIES[(n - 1) % REPLIES.length]!, Date.now()), open.current === cid ? 0 : 1));
    });
  }, [later, setChats]);

  const upload = useCallback(async (item: UploadItem, { signal, onProgress }: { signal: AbortSignal; onProgress: (f: number) => void }): Promise<Attachment> => {
    const size = await (item.kind === 'image' ? createImageBitmap(item.file).then((b) => { const s = { width: b.width, height: b.height }; b.close(); return s; }).catch(() => null) : null);
    for (let step = 1; step <= 8; step++) {
      await pause(110, signal);
      onProgress(step / 8);
    }
    const mediaId = `local:${++counter.current}`;
    files.set(mediaId, URL.createObjectURL(item.file));
    return { mediaId, name: item.name, mime: item.file.type, size: item.file.size, width: size?.width ?? null, height: size?.height ?? null, duration: item.duration ?? null };
  }, [files]);

  const media = useMemo<MediaSource>(() => ({
    url: async (mediaId) => {
      const url = DEMO_FILES[mediaId] ?? files.get(mediaId);
      if (!url) throw new Error('Unknown demo file');
      return url;
    },
    forget: () => {},
    autoLoadImages: true,
  }), [files]);

  return useMemo(() => ({
    media, typingIn, drafts, read, send, upload,
    edit: async (cid: string, id: string, text: string) => setChats((all) => changeMessage(all, cid, id, (m) => ({ ...m, text, editedAt: Date.now() }))),
    react: async (cid: string, id: string, emoji: string | null) => setChats((all) => changeMessage(all, cid, id, (m) => reacted(m, DEMO_UID, emoji))),
    remove: (cid: string, id: string) => setChats((all) => changeMessage(all, cid, id, (m) => deleted(m, Date.now()))),
    hide: (cid: string, id: string) => setChats((all) => hideMessage(all, cid, id)),
    pin: (cid: string, id: string, pinned: boolean) => setChats((all) => pinMessage(all, cid, id, pinned, Date.now())),
    setState: (cid: string, patch: Partial<DemoChat['state']>) => setChats((all) => changeState(all, cid, patch)),
    forward: (message: Message, targets: string[]) => {
      const copies = targets.map((cid) => ({ cid, id: `local-${++counter.current}` }));
      const at = Date.now();
      setChats((all) => copies.reduce((next, copy) => appendMessage(next, copy.cid, forwardedCopy(message, copy.id, at)), all));
    },
  }), [media, typingIn, drafts, read, send, upload, setChats]);
}
