'use client';

import { Lock, MessagesSquare } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Button, buttonClass } from '@/components/ui/button';
import { ConfirmDialog, Dialog } from '@/components/ui/dialog';
import { Spinner } from '@/components/ui/spinner';
import { EmptyState, RowSkeletons } from '@/components/ui/states';
import { useSession, useUid } from '@/features/auth/session';
import { useBlocked, usePersonActions } from '@/features/contacts/hooks';
import { DetailsPanel } from '@/features/conversations/details-panel';
import { useEntries, useWorkspace, type Entry } from '@/features/conversations/workspace';
import { canPinMessages } from '@/features/groups/permissions';
import { displayNameOf, useProfiles } from '@/features/profile/profiles';
import { usePresence } from '@/features/presence/presence';
import { useTypers } from '@/features/presence/typing';
import { api } from '@/services/api';
import { toast, toastError } from '@/stores/toast';
import type { Message } from '@/types/models';
import { formatLastSeen } from '@/utils/format';
import { Composer } from './composer';
import { bottomInset, topInset } from './insets';
import { ForwardDialog } from './forward-dialog';
import { MessageList } from './message-list';
import { MessageSearch } from './message-search';
import { MessageText } from './message-bubble';
import { PinnedBar } from './pinned-bar';
import { firstUnreadId, mergeMessages } from './model';
import { discard, outboxMessage, retry, useOutbox } from './outbox';
import { cachedMessages, markRead, setConversationState, setReaction } from './repository';
import { ThreadHeader } from './thread-header';
import { useComposerDriver } from './use-composer-driver';
import { useMembers, useMessages, usePinnedMessages, useReceipts } from './use-messages';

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
  const loaded = useWorkspace((s) => s.loaded);
  const missing = useWorkspace((s) => !!s.missing[cid]);

  // A very old conversation may not be in the loaded list; this asks for it directly.
  useEffect(() => {
    useWorkspace.setState({ openId: cid });
    return () => useWorkspace.setState({ openId: null });
  }, [cid]);

  if (!entry) {
    return (
      <div className="panel-chat flex flex-1 flex-col">
        {loaded && missing ? <Unavailable /> : <div className="pt-safe p-4"><RowSkeletons count={4} /></div>}
      </div>
    );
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
  const read = useWorkspace((s) => s.reads[cid]);
  const readCount = read?.readCount;
  const receipts = useReceipts(cid);
  const showReceipts = useSession((s) => s.preferences.readReceipts);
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
  const [pinnedPreview, setPinnedPreview] = useState<Message | null>(null);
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

  if (!unreadFrom && read && !history.loading) {
    setUnreadFrom({ id: firstUnreadId(history.messages, read.lastReadAt, uid, unread) });
  }

  const pinnedIds = useMemo(() => conversation.pins.map((p) => p.messageId), [conversation.pins]);
  const pinnedSet = useMemo(() => new Set(pinnedIds), [pinnedIds]);
  const pinned = usePinnedMessages(cid, pinnedIds).filter((m) => !m.deletedAt);
  const myRole = me?.role ?? 'member';
  const canPin = conversation.type !== 'group' || canPinMessages(myRole);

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

  const setPinned = (message: Message, pinnedNow: boolean) =>
    api('/api/messages/pin', { body: { conversationId: cid, messageId: message.id, pinned: pinnedNow } })
      .then(() => toast(pinnedNow ? 'Pinned' : 'Unpinned'))
      .catch((e) => toastError(e));

  // A pinned message may be further back than what is loaded; then it is shown on its own.
  const showPinned = (message: Message) => {
    if (messages.some((m) => m.id === message.id)) setJumpTo({ id: message.id, at: Date.now() });
    else setPinnedPreview(message);
  };

  const clearContext = useCallback(() => { setReplyTo(null); setEditing(null); }, []);

  const confirmDelete = async () => {
    setDeleteBusy(true);
    try {
      await api('/api/messages/delete', { body: { conversationId: cid, messageId: deleting!.id } });
      void history.refresh(deleting!.id);
      setDeleting(null);
    } catch (e) { toastError(e); }
    finally { setDeleteBusy(false); }
  };

  const loadSaved = useCallback(() => cachedMessages(cid), [cid]);
  const composer = useComposerDriver(conversation);
  const [prefill, setPrefill] = useState<{ text: string; at: number } | null>(null);

  if (history.error === 'denied') return <div className="panel-chat flex flex-1 flex-col"><Unavailable /></div>;

  const online = presence?.online;
  const typingText = typers.length === 0 ? null
    : conversation.type === 'direct' ? 'typing…'
    : typers.length === 1 ? `${displayNameOf(profiles[typers[0]!])} is typing…`
    : `${typers.length} people are typing…`;
  const subtitle = typingText ?? (conversation.type === 'saved' ? 'Only you can see this'
    : conversation.type === 'group'
    ? `${conversation.memberIds.length} members`
    : online ? 'Online' : presence?.lastSeen ? formatLastSeen(presence.lastSeen) : '');
  const iBlocked = !!peerId && !!blocked?.includes(peerId);

  // States that replace the list sit between the floating header and composer.
  const between = { paddingTop: 'var(--top-inset, 0px)', paddingBottom: 'var(--bottom-inset, 0px)' };
  const loadingMessages = <div style={between} className="flex flex-1 items-center justify-center"><Spinner size={22} label="Loading messages" /></div>;

  return (
    <div className="flex min-w-0 flex-1 md:gap-2.5">
      <section aria-label={`Conversation with ${title}`} className="panel-chat relative flex min-w-0 flex-1 flex-col overflow-hidden">
        <div ref={topInset} className="absolute inset-x-0 top-0 z-20">
          <ThreadHeader
            title={title} subtitle={subtitle} typing={!!typingText} avatarUrl={entry.avatarUrl} seed={peerId ?? cid} online={online} saved={conversation.type === 'saved'}
            searching={searching} detailsOpen={panel}
            onBack={() => router.push('/chats')} onSearch={() => setSearching((v) => !v)} onDetails={() => setPanel((v) => !v)}
          />
          {pinned.length > 0 && !searching && (
            <PinnedBar pinned={pinned} profiles={profiles} canUnpin={canPin && !conversation.locked} onShow={showPinned} onUnpin={(m) => void setPinned(m, false)} />
          )}
          {searching && <MessageSearch loadSaved={loadSaved} uid={uid} loaded={messages} profiles={profiles} onClose={() => setSearching(false)} onJump={(id) => setJumpTo({ id, at: Date.now() })} />}
        </div>

        <div className="flex min-h-0 flex-1 flex-col">
          {history.error === 'failed' ? (
            <div style={between} className="flex flex-1"><EmptyState title="Messages couldn’t be loaded" className="m-auto">Check your connection and reopen this conversation.</EmptyState></div>
          ) : history.loading && messages.length === 0 ? (
            loadingMessages
          ) : messages.length === 0 ? (
            <div style={between} className="flex flex-1">
              <EmptyState icon={MessagesSquare} title="No messages yet" className="m-auto"
                action={!history.fromCache && !conversation.locked
                  ? <Button variant="secondary" size="sm" onClick={() => setPrefill({ text: 'Hello 👋', at: Date.now() })}>Say hello</Button>
                  : undefined}>
                {history.fromCache ? 'Nothing is saved on this device. Messages appear when you reconnect.' : `Messages you send to ${title} appear here.`}
              </EmptyState>
            </div>
          ) : !unreadFrom && !history.fromCache ? (
            loadingMessages
          ) : (
            <MessageList
              uid={uid} conversation={conversation} messages={messages} members={members} receipts={receipts} showReceipts={showReceipts}
              pinnedIds={pinnedSet} canPin={canPin} onPin={(m, on) => void setPinned(m, on)} profiles={profiles} typing={typers.length > 0}
              unreadFrom={unreadFrom?.id ?? null} hasMore={history.hasMore} loadingOlder={history.loadingOlder}
              jumpTo={jumpTo} scrollSignal={scrollSignal} onLoadOlder={() => void history.loadOlder()}
              onBottomChange={setAtBottom}
              onReply={(m) => { setEditing(null); setReplyTo(m); }}
              onEdit={(m) => { setReplyTo(null); setEditing(m); }}
              onDelete={setDeleting} onForward={setForwarding}
              onReact={(m, emoji) => setReaction(cid, m.id, uid, emoji)}
              onRetry={(id) => void retry(id)} onDiscard={(id) => void discard(id)}
            />
          )}
        </div>

        <div ref={bottomInset} className="absolute inset-x-0 bottom-0 z-10">
          {conversation.locked ? (
            <div className="pb-safe px-2 pt-1 md:px-3">
              <div className="glass mx-auto mb-2 flex w-fit max-w-full flex-wrap items-center justify-center gap-3 rounded-[22px] px-5 py-3 text-center text-[14px] text-muted md:mb-3">
                <Lock className="size-4" aria-hidden="true" />
                <span>{iBlocked ? 'You blocked this person.' : 'You can’t send messages in this conversation.'}</span>
                {iBlocked && <button type="button" className="font-semibold text-accent-text" onClick={() => void people.setBlocked(peerId!, false)}>Unblock</button>}
              </div>
            </div>
          ) : (
            <Composer
              driver={composer} replyTo={replyTo} editing={editing} prefill={prefill}
              replyName={replyTo ? (replyTo.senderId === uid ? 'yourself' : displayNameOf(profiles[replyTo.senderId])) : ''}
              onDone={clearContext} onSent={() => setScrollSignal((n) => n + 1)}
            />
          )}
        </div>
      </section>

      {panel && <DetailsPanel entry={entry} members={members} profiles={profiles} onClose={() => setPanel(false)} />}
      {pinnedPreview && (
        <Dialog open onClose={() => setPinnedPreview(null)} title={`Pinned by ${displayNameOf(profiles[conversation.pins.find((p) => p.messageId === pinnedPreview.id)?.pinnedBy ?? ''])}`}>
          <p className="mb-2 text-[12.5px] text-faint">{displayNameOf(profiles[pinnedPreview.senderId])}, {new Date(pinnedPreview.createdAt).toLocaleString()}. This message is further back in the conversation than what is loaded.</p>
          <MessageText text={pinnedPreview.text || pinnedPreview.attachment?.name || ''} />
        </Dialog>
      )}
      {forwarding && <ForwardDialog sourceId={cid} message={forwarding} onClose={() => setForwarding(null)} />}
      <ConfirmDialog open={!!deleting} title="Delete message?" confirmLabel="Delete for everyone" loading={deleteBusy}
        onClose={() => setDeleting(null)} onConfirm={() => void confirmDelete()}
        body="The message and any attachment will be removed for everyone in this conversation. This can’t be undone." />
    </div>
  );
}
