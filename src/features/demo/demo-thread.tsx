'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Composer } from '@/features/chat/composer';
import type { ComposerDriver } from '@/features/chat/composer-driver';
import { bottomInset, topInset } from '@/features/chat/insets';
import { MessageList } from '@/features/chat/message-list';
import { MessageSearch } from '@/features/chat/message-search';
import { ThreadHeader } from '@/features/chat/thread-header';
import type { Message } from '@/types/models';
import { DEMO_PROFILES, DEMO_UID, type DemoChat } from './model';
import type { DemoActions } from './use-demo-actions';

const nothingSaved = async (): Promise<Message[]> => [];
const ignore = () => {};
const noPins = new Set<string>();

export function DemoThread({ chat, actions, initialUnread, onBack, onDelete }: {
  chat: DemoChat;
  actions: DemoActions;
  initialUnread: string | null;
  onBack: () => void;
  onDelete: (message: Message) => void;
}) {
  const cid = chat.conversation.id;
  const { drafts, send, upload, edit, read } = actions;
  const [unreadFrom] = useState(initialUnread);
  const [replyTo, setReplyTo] = useState<Message | null>(null);
  const [editing, setEditing] = useState<Message | null>(null);
  const [searching, setSearching] = useState(false);
  const [jumpTo, setJumpTo] = useState<{ id: string; at: number } | null>(null);
  const [scrollSignal, setScrollSignal] = useState(0);
  const typing = actions.typingIn === cid;

  useEffect(() => { read(cid); }, [read, cid, chat.messages.length]);

  const loadDraft = useCallback(async () => drafts.get(cid) ?? '', [drafts, cid]);
  const saveDraft = useCallback((text: string) => void drafts.set(cid, text), [drafts, cid]);
  const driver = useMemo<ComposerDriver>(() => ({
    enterToSend: true, loadDraft, saveDraft,
    typing: { signal: ignore, stop: ignore },
    upload,
    send: (message) => send(chat, message),
    edit: (message, text) => edit(cid, message.id, text),
  }), [loadDraft, saveDraft, upload, send, edit, chat, cid]);

  const replier = replyTo && (replyTo.senderId === DEMO_UID ? 'yourself' : DEMO_PROFILES[replyTo.senderId]!.displayName);
  const subtitle = typing ? 'typing…'
    : chat.conversation.type === 'group' ? `${chat.members.length} members`
    : chat.peerId === 'mina' ? 'Online' : '';

  return (
    <section aria-label={`Conversation with ${chat.title}`} className="panel-chat relative flex min-w-0 flex-1 flex-col overflow-hidden">
      <div ref={topInset} className="absolute inset-x-0 top-0 z-20">
        <ThreadHeader title={chat.title} subtitle={subtitle} typing={typing} avatarUrl={null} seed={chat.peerId ?? cid}
          online={chat.peerId === 'mina'} searching={searching} detailsOpen={false} onBack={onBack} onSearch={() => setSearching((v) => !v)} />
        {searching && <MessageSearch loadSaved={nothingSaved} uid={DEMO_UID} loaded={chat.messages} profiles={DEMO_PROFILES} onClose={() => setSearching(false)} onJump={(id) => setJumpTo({ id, at: Date.now() })} />}
      </div>
      <div className="flex min-h-0 flex-1 flex-col">
        <MessageList
          uid={DEMO_UID} conversation={chat.conversation} messages={chat.messages} members={chat.members} receipts={chat.reads.filter((r) => r.uid !== DEMO_UID)} showReceipts
          pinnedIds={noPins} canPin={false} profiles={DEMO_PROFILES}
          unreadFrom={unreadFrom} hasMore={false} loadingOlder={false} jumpTo={jumpTo} scrollSignal={scrollSignal} typing={typing}
          onLoadOlder={ignore} onBottomChange={ignore}
          onReply={(m) => { setEditing(null); setReplyTo(m); }}
          onEdit={(m) => { setReplyTo(null); setEditing(m); }}
          onDelete={onDelete}
          onReact={(m, emoji) => actions.react(cid, m.id, emoji)}
          onRetry={ignore} onDiscard={ignore}
        />
      </div>
      <div ref={bottomInset} className="absolute inset-x-0 bottom-0 z-10">
        <Composer driver={driver} replyTo={replyTo} editing={editing} replyName={replier ?? ''}
          onDone={() => { setReplyTo(null); setEditing(null); }} onSent={() => setScrollSignal((n) => n + 1)} />
      </div>
    </section>
  );
}
