'use client';

import { Lock, MessagesSquare } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Button, buttonClass } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import { EmptyState, RowSkeletons } from '@/components/ui/states';
import { useSession, useUid } from '@/features/auth/session';
import { useBlocked, usePersonActions } from '@/features/contacts/hooks';
import { historyPages } from '@/features/search/history';
import { chatBackdrop, useCustomWallpaper } from '@/features/conversations/chat-wallpaper';
import { DetailsPanel } from '@/features/conversations/details-panel';
import { useEntries, useWorkspace, type Entry } from '@/features/conversations/workspace';
import { canModerateMessage, canPinMessages, canSendMessages } from '@/features/groups/permissions';
import { displayNameOf, useProfiles } from '@/features/profile/profiles';
import { usePresence } from '@/features/presence/presence';
import { useTypers } from '@/features/presence/typing';
import { openReport } from '@/features/reports/store';
import { LIMITS } from '@/lib/constants';
import { api } from '@/services/api';
import { toast, toastError } from '@/stores/toast';
import type { Message } from '@/types/models';
import { copyText } from '@/utils/clipboard';
import { formatLastSeen } from '@/utils/format';
import { Composer } from './composer';
import { ContextDialog } from './context-dialog';
import { DeleteDialog } from './delete-dialog';
import { bottomInset, topInset } from './insets';
import { ForwardDialog } from './forward-dialog';
import { MessageList } from './message-list';
import { MessageSearch } from './message-search';
import { PinnedBar } from './pinned-bar';
import { firstUnreadId, isShownTo, mergeMessages, readPositionSettled } from './model';
import { clearJump, useJumpRequest } from './jump-request';
import { discard, outboxMessage, retry, useOutbox } from './outbox';
import { cachedMessages, hideMessages, markRead, setConversationState, setReaction } from './repository';
import { SelectionBar } from './selection-bar';
import { ThreadHeader } from './thread-header';
import { useComposerDriver } from './use-composer-driver';
import { useMembers, useMessages, usePinnedMessages, useReceipts } from './use-messages';
import { useSeek } from './use-seek';
import { transcript, useSelection } from './use-selection';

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
  const readsFailed = useWorkspace((s) => s.readsFailed);
  const readsSynced = useWorkspace((s) => s.readsSynced);
  const readCount = read?.readCount;
  const showReceipts = useSession((s) => s.preferences.readReceipts);
  const receipts = useReceipts(cid, showReceipts);
  const typers = useTypers(cid, uid);
  const presence = usePresence(peerId);
  const blocked = useBlocked();
  const people = usePersonActions();

  const [replyTo, setReplyTo] = useState<Message | null>(null);
  const [editing, setEditing] = useState<Message | null>(null);
  const [forwarding, setForwarding] = useState<Message[] | null>(null);
  const [deleting, setDeleting] = useState<Message[] | null>(null);
  const [deleteBusy, setDeleteBusy] = useState<'me' | 'everyone' | null>(null);
  const [panel, setPanel] = useState(false);
  const [searching, setSearching] = useState(false);
  const [context, setContext] = useState<{ id: string; title: string } | null>(null);
  const [jumpTo, setJumpTo] = useState<{ id: string; at: number } | null>(null);
  // A search elsewhere in the app can ask to be shown a message here.
  const request = useJumpRequest((s) => (s.request?.cid === cid ? s.request : null));
  const [taken, setTaken] = useState(0);
  if (request && request.at !== taken) {
    setTaken(request.at);
    setJumpTo({ id: request.id, at: request.at });
  }
  useEffect(() => { if (request) clearJump(); }, [request]);
  const [scrollSignal, setScrollSignal] = useState(0);
  const [atBottom, setAtBottom] = useState(true);
  const [visible, setVisible] = useState(true);
  // Captured once, before this visit moves the read position. null = not decided yet.
  const [unreadFrom, setUnreadFrom] = useState<{ id: string | null; since: number } | null>(null);
  const [openedUnread] = useState(unread);

  const { hidden, clearedAt } = state;
  const messages = useMemo(
    () => mergeMessages(
      outbox.filter((i) => i.conversationId === cid).map((i) => outboxMessage(i, uid)),
      history.messages,
    )
      .filter((m) => isShownTo(m, { hidden, clearedAt }))
      .map((m) => (outbox.some((i) => i.id === m.id && i.status === 'failed') && m.pending ? { ...m, failed: true } : m)),
    [outbox, history.messages, cid, uid, hidden, clearedAt],
  );
  // Nothing before a "clear history" point is worth fetching.
  const hasMore = history.hasMore && !(clearedAt && history.messages[0] && history.messages[0].createdAt <= clearedAt);
  const selection = useSelection(messages);

  const senderIds = useMemo(
    () => [...new Set([...conversation.memberIds, ...conversation.participants, ...messages.flatMap((m) => [m.senderId, m.system?.targetId ?? m.senderId])])].sort(),
    [conversation.memberIds, conversation.participants, messages],
  );
  const profiles = useProfiles(senderIds);
  const me = members.find((m) => m.uid === uid);

  if (!unreadFrom && !history.loading && readPositionSettled({ known: !!read, failed: readsFailed, synced: readsSynced })) {
    setUnreadFrom({ id: read ? firstUnreadId(messages, read.lastReadAt, uid, unread) : null, since: read?.lastReadAt ?? 0 });
  }

  const pinnedIds = useMemo(() => conversation.pins.map((p) => p.messageId), [conversation.pins]);
  const pinnedSet = useMemo(() => new Set(pinnedIds), [pinnedIds]);
  const pinned = usePinnedMessages(cid, pinnedIds).filter((m) => !m.deletedAt && isShownTo(m, { hidden, clearedAt }));
  const myRole = me?.role ?? 'member';
  const group = conversation.type === 'group';
  const canPin = !group || canPinMessages(myRole, conversation.permissions);
  // Until the member record arrives, assume posting is allowed rather than flashing a notice.
  const canSend = !group || !me || canSendMessages(myRole, conversation.permissions);

  const seekingUnread = useRef(false);
  const seek = useSeek(
    { messages: history.messages, hasMore, loadingOlder: history.loadingOlder, loadOlder: history.loadOlder },
    (id) => {
      // A search for the first unread message also moves the "New messages" line there.
      const wasUnread = seekingUnread.current;
      seekingUnread.current = false;
      if (wasUnread) setUnreadFrom((current) => (current ? { ...current, id } : current));
      if (isShownTo({ id, createdAt: history.messages.find((m) => m.id === id)?.createdAt ?? 0, pending: false }, { hidden, clearedAt })) {
        setJumpTo({ id, at: Date.now() });
      } else toast('You removed that message from your view.');
    },
    (reason, target) => {
      seekingUnread.current = false;
      if (reason === 'missing') toast('That message is no longer available.');
      // A particular message can still be shown on its own, with its neighbours.
      else if ('id' in target) setContext({ id: target.id, title: 'Earlier message' });
      else toast('That is a long way back. Try again to keep looking.');
    },
  );
  const seekMessage = useCallback((id: string) => {
    if (hidden?.includes(id)) return void toast('You removed that message from your view.');
    seekingUnread.current = false;
    seek.start({ id });
  }, [seek, hidden]);
  const unreadEarlier = !!unreadFrom?.id && hasMore && (history.messages[0]?.createdAt ?? 0) > unreadFrom.since
    && openedUnread > messages.filter((m) => m.senderId !== uid && m.createdAt > unreadFrom.since).length;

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
    else setContext({ id: message.id, title: `Pinned by ${displayNameOf(profiles[conversation.pins.find((p) => p.messageId === message.id)?.pinnedBy ?? ''])}` });
  };
  const jumpFromElsewhere = (id: string) => {
    // On narrow screens the details panel covers the conversation, so it closes.
    if (!window.matchMedia('(min-width: 64rem)').matches) setPanel(false);
    setJumpTo({ id, at: Date.now() });
  };

  const clearContext = useCallback(() => { setReplyTo(null); setEditing(null); }, []);

  const finishDelete = () => { setDeleting(null); selection.stop(); };

  const deleteForEveryone = async () => {
    setDeleteBusy('everyone');
    let done = 0;
    try {
      for (const message of deleting!) {
        await api('/api/messages/delete', { body: { conversationId: cid, messageId: message.id } });
        void history.refresh(message.id);
        done += 1;
      }
      finishDelete();
    } catch (e) {
      toastError(e);
      if (done) { toast(`${done} deleted before it stopped.`); finishDelete(); }
    } finally { setDeleteBusy(null); }
  };

  const deleteForMe = async () => {
    const ids = deleting!.map((m) => m.id);
    if ((hidden?.length ?? 0) + ids.length > LIMITS.hiddenMessages) {
      toast(`You can remove up to ${LIMITS.hiddenMessages} messages one by one. Clear history for this chat instead.`);
      return;
    }
    // A message that never left this device is simply discarded.
    const unsent = new Set(outbox.filter((i) => i.conversationId === cid).map((i) => i.id));
    setDeleteBusy('me');
    const stored = ids.filter((id) => !unsent.has(id));
    try {
      await Promise.all(ids.filter((id) => unsent.has(id)).map(discard));
      // Offline, the change applies here at once and reaches the server later.
      if (stored.length) void hideMessages(uid, cid, stored).catch((e) => toastError(e, 'That couldn’t be saved. The messages are back.'));
      if (replyTo && ids.includes(replyTo.id)) setReplyTo(null);
      if (editing && ids.includes(editing.id)) setEditing(null);
      finishDelete();
    } catch (e) { toastError(e); }
    finally { setDeleteBusy(null); }
  };

  const mayDeleteForEveryone = (m: Message) => !m.deletedAt && !m.pending && (m.senderId === uid
    || (group && canModerateMessage(myRole, members.find((x) => x.uid === m.senderId)?.role ?? null)));

  const copySelected = () => copyText(transcript(selection.selected, profiles, uid))
    .then((ok) => { if (ok) { toast('Copied'); selection.stop(); } else toastError(null, "Couldn't copy."); });

  const loadSaved = useCallback(
    () => cachedMessages(cid).then((found) => found.filter((m) => isShownTo(m, { hidden, clearedAt }))),
    [cid, hidden, clearedAt],
  );
  const fetchPage = useMemo(() => historyPages(cid), [cid]);
  const isVisible = useCallback((m: Message) => isShownTo(m, { hidden, clearedAt }), [hidden, clearedAt]);
  const composer = useComposerDriver(conversation);
  const backdrop = chatBackdrop(useCustomWallpaper(cid), state.wallpaper);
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
      <section aria-label={`Conversation with ${title}`} className="panel-chat relative flex min-w-0 flex-1 flex-col overflow-hidden" {...backdrop}>
        <div ref={topInset} className="absolute inset-x-0 top-0 z-20">
          <ThreadHeader
            title={title} subtitle={subtitle} typing={!!typingText} avatarUrl={entry.avatarUrl} seed={peerId ?? cid} online={online} saved={conversation.type === 'saved'}
            searching={searching} detailsOpen={panel}
            onBack={() => router.push('/chats')} onSearch={() => setSearching((v) => !v)} onDetails={() => setPanel((v) => !v)}
          />
          {pinned.length > 0 && !searching && (
            <PinnedBar pinned={pinned} profiles={profiles} canUnpin={canPin && !conversation.locked} onShow={showPinned} onUnpin={(m) => void setPinned(m, false)} />
          )}
          {searching && (
            <MessageSearch loadSaved={loadSaved} uid={uid} loaded={messages} profiles={profiles} fetchPage={fetchPage} complete={!hasMore && !history.fromCache}
              isVisible={isVisible} senders={conversation.type === 'saved' ? undefined : senderIds.map((id) => ({ uid: id, name: id === uid ? 'You' : displayNameOf(profiles[id]) }))}
              onClose={() => setSearching(false)} onJump={(id) => setJumpTo({ id, at: Date.now() })} />
          )}
          {seek.seeking && (
            <div role="status" className="glass-strong animate-rise mx-auto mt-1.5 flex w-fit items-center gap-2.5 rounded-full py-1.5 pr-2 pl-3.5 text-[13px]">
              <Spinner />Looking further back…
              <button type="button" onClick={seek.cancel} className="rounded-full px-2 py-0.5 font-semibold text-accent-text">Stop</button>
            </div>
          )}
        </div>

        <div className="flex min-h-0 flex-1 flex-col">
          {history.error === 'failed' ? (
            <div style={between} className="flex flex-1"><EmptyState title="Messages couldn’t be loaded" className="m-auto">Check your connection and reopen this conversation.</EmptyState></div>
          ) : history.loading && messages.length === 0 ? (
            loadingMessages
          ) : messages.length === 0 && !hasMore ? (
            <div style={between} className="flex flex-1">
              <EmptyState icon={MessagesSquare} title="No messages yet" className="m-auto"
                action={!history.fromCache && !conversation.locked && canSend
                  ? <Button variant="secondary" size="sm" onClick={() => setPrefill({ text: 'Hello 👋', at: Date.now() })}>Say hello</Button>
                  : undefined}>
                {history.fromCache ? 'Nothing is saved on this device. Messages appear when you reconnect.' : clearedAt ? 'You cleared this history. New messages appear here.' : `Messages you send to ${title} appear here.`}
              </EmptyState>
            </div>
          ) : !unreadFrom && !history.fromCache ? (
            loadingMessages
          ) : (
            <MessageList
              uid={uid} conversation={conversation} messages={messages} members={members} receipts={receipts} showReceipts={showReceipts}
              pinnedIds={pinnedSet} canPin={canPin} onPin={(m, on) => void setPinned(m, on)} profiles={profiles} typing={typers.length > 0}
              unreadFrom={unreadFrom?.id ?? null} hasMore={hasMore}
              canSend={canSend} canHide selection={selection.ids ? { ids: selection.ids, toggle: selection.toggle } : undefined}
              onSelect={selection.start} onSeek={seekMessage} unreadEarlier={unreadEarlier}
              onSeekUnread={() => { if (unreadFrom) { seekingUnread.current = true; seek.start({ since: unreadFrom.since, uid }); } }} loadingOlder={history.loadingOlder}
              jumpTo={jumpTo} scrollSignal={scrollSignal} onLoadOlder={() => void history.loadOlder()}
              onBottomChange={setAtBottom}
              onReply={(m) => { setEditing(null); setReplyTo(m); }}
              onEdit={(m) => { setReplyTo(null); setEditing(m); }}
              onDelete={(m) => setDeleting([m])} onForward={(m) => setForwarding([m])}
              onReport={(m) => openReport({ targetType: 'message', userId: m.senderId, conversationId: cid, messageId: m.id })}
              onReact={(m, emoji) => setReaction(cid, m.id, uid, emoji)}
              onRetry={(id) => void retry(id)} onDiscard={(id) => void discard(id)}
            />
          )}
        </div>

        <div ref={bottomInset} className="absolute inset-x-0 bottom-0 z-10">
          {selection.ids && (
            <SelectionBar
              count={selection.selected.length} onCancel={selection.stop}
              canCopy={selection.selected.some((m) => !m.deletedAt && m.text)} onCopy={() => void copySelected()}
              canForward={selection.selected.some((m) => !m.deletedAt && !m.pending)}
              onForward={() => setForwarding(selection.selected.filter((m) => !m.deletedAt && !m.pending && m.type !== 'system'))}
              onDelete={() => setDeleting(selection.selected)}
            />
          )}
          <div hidden={!!selection.ids}>
          {conversation.locked ? (
            <div className="pb-safe px-2 pt-1 md:px-3">
              <div className="glass mx-auto mb-2 flex w-fit max-w-full flex-wrap items-center justify-center gap-3 rounded-[22px] px-5 py-3 text-center text-[14px] text-muted md:mb-3">
                <Lock className="size-4" aria-hidden="true" />
                <span>{iBlocked ? 'You blocked this person.' : 'You can’t send messages in this conversation.'}</span>
                {iBlocked && <button type="button" className="font-semibold text-accent-text" onClick={() => void people.setBlocked(peerId!, false)}>Unblock</button>}
              </div>
            </div>
          ) : !canSend ? (
            <div className="pb-safe px-2 pt-1 md:px-3">
              <p className="glass mx-auto mb-2 flex w-fit max-w-full items-center gap-2.5 rounded-[22px] px-5 py-3 text-center text-[14px] text-muted md:mb-3">
                <Lock className="size-4 shrink-0" aria-hidden="true" />Only the owner and admins can send messages here.
              </p>
            </div>
          ) : (
            <Composer
              driver={composer} replyTo={replyTo} editing={editing} prefill={prefill}
              replyName={replyTo ? (replyTo.senderId === uid ? 'yourself' : displayNameOf(profiles[replyTo.senderId])) : ''}
              onDone={clearContext} onSent={() => setScrollSignal((n) => n + 1)}
            />
          )}
          </div>
        </div>
      </section>

      {panel && <DetailsPanel entry={entry} members={members} profiles={profiles} onClose={() => setPanel(false)} onJump={jumpFromElsewhere} />}
      {context && (
        <ContextDialog cid={cid} id={context.id} title={context.title} uid={uid} profiles={profiles} isVisible={isVisible} onClose={() => setContext(null)} />
      )}
      {forwarding && <ForwardDialog sourceId={cid} messages={forwarding} onClose={() => { setForwarding(null); selection.stop(); }} />}
      {deleting && (
        <DeleteDialog count={deleting.length} busy={deleteBusy} canForEveryone={deleting.every(mayDeleteForEveryone)}
          onForMe={() => void deleteForMe()} onForEveryone={() => void deleteForEveryone()} onClose={() => setDeleting(null)} />
      )}
    </div>
  );
}
