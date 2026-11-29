'use client';

import { doc, getDoc } from 'firebase/firestore';
import { ChevronLeft, Lock, MessagesSquare, PanelRight, Search } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Avatar } from '@/components/ui/avatar';
import { buttonClass, IconButton } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/dialog';
import { Spinner } from '@/components/ui/spinner';
import { EmptyState, RowSkeletons } from '@/components/ui/states';
import { useUid } from '@/features/auth/session';
import { useBlocked, usePersonActions } from '@/features/contacts/hooks';
import { DetailsPanel } from '@/features/conversations/details-panel';
import { useEntries, useWorkspace, type Entry } from '@/features/conversations/workspace';
import { displayNameOf, useProfiles } from '@/features/profile/profiles';
import { usePresence } from '@/features/presence/presence';
import { useTypers } from '@/features/presence/typing';
import { firebase } from '@/lib/firebase/client';
import { api } from '@/services/api';
import { toastError } from '@/stores/toast';
import type { Message } from '@/types/models';
import { formatLastSeen } from '@/utils/format';
import { Composer } from './composer';
import { ForwardDialog } from './forward-dialog';
import { MessageList } from './message-list';
import { MessageSearch } from './message-search';
import { firstUnreadId, mergeMessages } from './model';
import { outboxMessage, useOutbox } from './outbox';
import { markRead, setConversationState } from './repository';
import { useMembers, useMessages } from './use-messages';

function Unavailable() {
  return (
    <EmptyState icon={MessagesSquare} title="Conversation unavailable" className="m-auto"
      action={<Link href="/chats" className={buttonClass('secondary', 'sm')}>Back to chats</Link>}>
      It may have been removed, or you’re no longer a member.
    </EmptyState>
  );
}

export function ChatView({ cid }: { cid: string }) {
  const entry = useEntries().find((e) => e.conversation.id === cid);
  const { loaded, synced } = useWorkspace();
  const uid = useUid();
  // A newly created or very old conversation may not be in the list yet.
  const [lookup, setLookup] = useState<'pending' | 'missing'>('pending');
  const raw = useWorkspace((s) => s.conversations.some((c) => c.id === cid));

  useEffect(() => {
    if (raw || !synced) return;
    const timer = setTimeout(() => {
      getDoc(doc(firebase().db, 'conversations', cid)).then(
        (s) => { if (!s.exists() || !s.data().memberIds.includes(uid)) setLookup('missing'); },
        () => setLookup('missing'),
      );
    }, 2500);
    return () => clearTimeout(timer);
  }, [raw, synced, cid, uid]);

  if (!entry) {
    if (loaded && lookup === 'missing') return <Unavailable />;
    return <div className="flex-1 p-4"><RowSkeletons count={4} /></div>;
  }
  return <Thread key={cid} entry={entry} />;
}

function Thread({ entry }: { entry: Entry }) {
  const { conversation, peerId, title, unread, state } = entry;
  const cid = conversation.id;
  const uid = useUid();
  const router = useRouter();
  const history = useMessages(cid);
  const members = useMembers(cid);
  const outbox = useOutbox((s) => s.items);
  const readCount = useWorkspace((s) => s.readCounts[cid]);
  const typers = useTypers(cid, uid);
  const presence = usePresence(peerId);
  const blocked = useBlocked();
  const people = usePersonActions();

  const [replyTo, setReplyTo] = useState<Message | null>(null);
  const [editing, setEditing] = useState<Message | null>(null);
  const [forwarding, setForwarding] = useState<Message | null>(null);
  const [deleting, setDeleting] = useState<Message | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [panel, setPanel] = useState(false);
  const [searching, setSearching] = useState(false);
  const [jumpTo, setJumpTo] = useState<{ id: string; at: number } | null>(null);
  const [scrollSignal, setScrollSignal] = useState(0);
  const [atBottom, setAtBottom] = useState(true);
  const [visible, setVisible] = useState(true);
  // Captured once, before this visit moves the read position. null = not decided yet.
  const [unreadFrom, setUnreadFrom] = useState<{ id: string | null } | null>(null);
  const openedUnread = useRef<number | null>(null);

  const messages = useMemo(
    () => mergeMessages(
      outbox.filter((i) => i.conversationId === cid).map((i) => outboxMessage(i, uid)),
      history.messages,
    ).map((m) => (outbox.some((i) => i.id === m.id && i.status === 'failed') && m.pending ? { ...m, failed: true } : m)),
    [outbox, history.messages, cid, uid],
  );

  const senderIds = useMemo(
    () => [...new Set([...conversation.memberIds, ...conversation.participants, ...messages.flatMap((m) => [m.senderId, m.system?.targetId ?? m.senderId])])].sort(),
    [conversation.memberIds, conversation.participants, messages],
  );
  const profiles = useProfiles(senderIds);
  const me = members.find((m) => m.uid === uid);

  if (!unreadFrom && me && readCount !== undefined && !history.loading) {
    setUnreadFrom({ id: firstUnreadId(history.messages, me.lastReadAt, uid, unread) });
  }

  useEffect(() => { openedUnread.current ??= unread; }, [unread]);

  useEffect(() => {
    const update = () => setVisible(document.visibilityState === 'visible');
    update();
    document.addEventListener('visibilitychange', update);
    return () => document.removeEventListener('visibilitychange', update);
  }, []);

  // Opening a conversation clears a manual "unread" flag.
  useEffect(() => {
    if (state.markedUnread) setConversationState(uid, cid, { markedUnread: false }).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only on open
  }, [uid, cid]);

  // One debounced write advances the read position, only while the end is actually on screen.
  const ready = unreadFrom !== null;
  useEffect(() => {
    if (!ready || !atBottom || !visible || conversation.hasPendingWrites) return;
    if (readCount === undefined || readCount >= conversation.messageCount) return;
    const timer = setTimeout(() => void markRead(cid, uid, conversation.messageCount).catch(() => {}), 700);
    return () => clearTimeout(timer);
  }, [ready, atBottom, visible, readCount, conversation.messageCount, conversation.hasPendingWrites, cid, uid]);

  const clearContext = useCallback(() => { setReplyTo(null); setEditing(null); }, []);

  const confirmDelete = async () => {
    setDeleteBusy(true);
    try {
      await api('/api/messages/delete', { body: { conversationId: cid, messageId: deleting!.id } });
      setDeleting(null);
    } catch (e) { toastError(e); }
    finally { setDeleteBusy(false); }
  };

  if (history.error === 'denied') return <Unavailable />;

  const online = presence?.online;
  const typingText = typers.length === 0 ? null
    : conversation.type === 'direct' ? 'typing…'
    : typers.length === 1 ? `${displayNameOf(profiles[typers[0]!])} is typing…`
    : `${typers.length} people are typing…`;
  const subtitle = typingText ?? (conversation.type === 'group'
    ? `${conversation.memberIds.length} members`
    : online ? 'Online' : presence?.lastSeen ? formatLastSeen(presence.lastSeen) : '');
  const iBlocked = !!peerId && !!blocked?.includes(peerId);

  return (
    <div className="flex min-w-0 flex-1">
      <section aria-label={`Conversation with ${title}`} className="flex min-w-0 flex-1 flex-col bg-canvas">
        <header className="pt-safe shrink-0 border-b border-line bg-surface">
          <div className="flex h-15 items-center gap-1.5 px-2 md:px-3">
            <button type="button" aria-label="Back to chats" onClick={() => router.push('/chats')} className="flex size-10 items-center justify-center rounded-control md:hidden"><ChevronLeft className="size-6" /></button>
            <button type="button" onClick={() => setPanel((v) => !v)} className="flex min-w-0 flex-1 items-center gap-3 rounded-control py-1 pr-2 pl-1 text-left">
              <Avatar name={title} src={entry.avatarUrl} seed={peerId ?? cid} size={38} online={online} />
              <span className="min-w-0">
                <h1 className="truncate text-[15.5px] leading-5 font-semibold">{title}</h1>
                <span aria-live="polite" className={typingText ? 'block truncate text-[12.5px] text-accent-text' : 'block truncate text-[12.5px] text-faint'}>{subtitle}</span>
              </span>
            </button>
            <IconButton label="Search in conversation" active={searching} onClick={() => setSearching((v) => !v)}><Search className="size-5" strokeWidth={1.75} /></IconButton>
            <IconButton label="Conversation details" active={panel} onClick={() => setPanel((v) => !v)}><PanelRight className="size-5" strokeWidth={1.75} /></IconButton>
          </div>
        </header>

        {searching && <MessageSearch cid={cid} uid={uid} loaded={messages} profiles={profiles} onClose={() => setSearching(false)} onJump={(id) => setJumpTo({ id, at: Date.now() })} />}

        {history.error === 'failed' ? (
          <EmptyState title="Messages couldn’t be loaded" className="flex-1">Check your connection and reopen this conversation.</EmptyState>
        ) : history.loading && messages.length === 0 ? (
          <div className="flex flex-1 items-center justify-center"><Spinner size={22} label="Loading messages" /></div>
        ) : messages.length === 0 ? (
          <EmptyState icon={MessagesSquare} title="No messages yet" className="flex-1">
            {history.fromCache ? 'Nothing is saved on this device. Messages appear when you reconnect.' : `Say hello to ${title}.`}
          </EmptyState>
        ) : !unreadFrom && !history.fromCache ? (
          <div className="flex flex-1 items-center justify-center"><Spinner size={22} label="Loading messages" /></div>
        ) : (
          <MessageList
            conversation={conversation} messages={messages} members={members} profiles={profiles}
            unreadFrom={unreadFrom?.id ?? null} hasMore={history.hasMore} loadingOlder={history.loadingOlder}
            jumpTo={jumpTo} scrollSignal={scrollSignal} onLoadOlder={() => void history.loadOlder()}
            onBottomChange={setAtBottom}
            onReply={(m) => { setEditing(null); setReplyTo(m); }}
            onEdit={(m) => { setReplyTo(null); setEditing(m); }}
            onDelete={setDeleting} onForward={setForwarding}
          />
        )}

        {conversation.locked ? (
          <div className="pb-safe shrink-0 border-t border-line bg-surface">
            <div className="flex flex-wrap items-center justify-center gap-3 px-4 py-4 text-[14px] text-muted">
              <Lock className="size-4" aria-hidden="true" />
              <span>{iBlocked ? 'You blocked this person.' : 'You can’t send messages in this conversation.'}</span>
              {iBlocked && <button type="button" className="font-semibold text-accent-text" onClick={() => void people.setBlocked(peerId!, false)}>Unblock</button>}
            </div>
          </div>
        ) : (
          <Composer
            conversation={conversation} replyTo={replyTo} editing={editing}
            replyName={replyTo ? (replyTo.senderId === uid ? 'yourself' : displayNameOf(profiles[replyTo.senderId])) : ''}
            onDone={clearContext} onSent={() => setScrollSignal((n) => n + 1)}
          />
        )}
      </section>

      {panel && <DetailsPanel entry={entry} members={members} profiles={profiles} onClose={() => setPanel(false)} />}
      {forwarding && <ForwardDialog sourceId={cid} message={forwarding} onClose={() => setForwarding(null)} />}
      <ConfirmDialog open={!!deleting} title="Delete message?" confirmLabel="Delete for everyone" loading={deleteBusy}
        onClose={() => setDeleting(null)} onConfirm={() => void confirmDelete()}
        body="The message and any attachment will be removed for everyone in this conversation. This can’t be undone." />
    </div>
  );
}
