'use client';

import { Archive, ArchiveRestore, Bell, BellOff, MailOpen, MessageSquarePlus, MessagesSquare, Pin, PinOff, Search, SquarePen, TextSearch } from 'lucide-react';
import { Avatar } from '@/components/ui/avatar';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { buttonClass } from '@/components/ui/button';
import { ContextMenu, type Anchor, type MenuItem } from '@/components/ui/menu';
import { EmptyState, RowSkeletons } from '@/components/ui/states';
import { useUid } from '@/features/auth/session';
import { useDrafts } from '@/features/chat/drafts';
import { filterConversations, type ConversationFilter } from '@/features/chat/model';
import { markRead, setConversationState, type StatePatch } from '@/features/chat/repository';
import { displayNameOf, useProfiles } from '@/features/profile/profiles';
import { usePresence } from '@/features/presence/presence';
import { GlobalSearch } from '@/features/search/global-search';
import { useLongPress } from '@/hooks/use-long-press';
import { toast, toastError } from '@/stores/toast';
import { formatListTime } from '@/utils/format';
import { ConversationRow } from './conversation-row';
import { ListFrame, NEW_BUTTON } from './list-frame';
import { MuteDialog, UNMUTE } from './mute-dialog';
import { useSavedMessages } from './saved';
import { useListSort } from './use-list-sort';
import { loadMoreConversations, pinRefusal, useEntries, useWorkspace, type Entry } from './workspace';

const EMPTY: Record<ConversationFilter, string> = {
  all: 'Start a conversation with someone by their username.',
  unread: 'You’re all caught up.',
  groups: 'Groups you create or join appear here.',
  archived: 'Archived conversations are kept here, out of the way.',
};

export function ConversationList() {
  const uid = useUid();
  const entries = useEntries();
  const { loaded, error, conversations, pageSize } = useWorkspace();
  const selected = useParams<{ conversationId?: string }>().conversationId;
  const [filter, setFilter] = useState<ConversationFilter>('all');
  const [query, setQuery] = useState('');
  const [menu, setMenu] = useState<{ entry: Entry; anchor: Anchor } | null>(null);
  const [muting, setMuting] = useState<Entry | null>(null);
  const [searchingMessages, setSearchingMessages] = useState(false);
  const [sort, setSort] = useListSort();
  const visible = filterConversations(entries, filter, query, sort);
  const saved = useSavedMessages();
  // Until it has been opened once, Saved Messages is offered as a row of its own.
  const offerSaved = loaded && !error && !saved.exists && filter === 'all' && !query.trim();
  const senders = useProfiles(entries.flatMap((e) => (e.conversation.type === 'group' && e.conversation.lastMessage ? [e.conversation.lastMessage.senderId] : [])));

  const update = (cid: string, patch: StatePatch) =>
    setConversationState(uid, cid, patch).catch(() => toastError(null, "Couldn't update this conversation."));

  const items = (e: Entry): MenuItem[] => {
    const id = e.conversation.id;
    const set = (patch: StatePatch) => update(id, patch);
    const unread = e.unread > 0 || e.state.markedUnread;
    return [
      { label: e.state.pinned ? 'Unpin' : 'Pin', icon: e.state.pinned ? PinOff : Pin, onSelect: () => {
        const refusal = e.state.pinned ? null : pinRefusal();
        if (refusal) toast(refusal);
        else void set({ pinned: !e.state.pinned });
      } },
      { label: unread ? 'Mark as read' : 'Mark as unread', icon: MailOpen, onSelect: () => {
        void set({ markedUnread: !unread });
        if (e.unread > 0) markRead(id, uid, e.conversation.messageCount).catch(() => {});
      } },
      e.state.muted
        ? { label: 'Unmute', icon: Bell, onSelect: () => void set(UNMUTE) }
        : { label: 'Mute…', icon: BellOff, onSelect: () => setMuting(e) },
      { label: e.state.archived ? 'Restore' : 'Archive', icon: e.state.archived ? ArchiveRestore : Archive, onSelect: () => void set({ archived: !e.state.archived }) },
    ];
  };

  return (
    <>
      <ListFrame
        query={query} onQuery={setQuery} filter={filter} onFilter={setFilter} sort={sort} onSort={setSort}
        action={<Link href="/chats/new" aria-label="New conversation" title="New conversation" className={NEW_BUTTON}><SquarePen className="size-[19px]" strokeWidth={1.75} /></Link>}
      >
        {loaded && !error && entries.length > 0 && (
          <button type="button" onClick={() => setSearchingMessages(true)} className="mb-0.5 flex min-h-10 w-full items-center gap-2.5 rounded-control px-3 text-left text-[13.5px] font-medium text-accent-text hover:bg-hover">
            <TextSearch className="size-4 shrink-0" aria-hidden="true" />
            <span className="truncate">{query.trim() ? `Search messages for “${query.trim()}”` : 'Search all messages'}</span>
          </button>
        )}
        {offerSaved && (
          <button type="button" onClick={() => void saved.open()} disabled={saved.opening}
            className="mb-0.5 flex min-h-[68px] w-full items-center gap-3 rounded-surface px-2.5 py-2.5 text-left transition-colors hover:bg-hover disabled:opacity-60">
            <Avatar name="Saved Messages" saved />
            <span className="min-w-0 flex-1">
              <span className="block truncate font-medium">Saved Messages</span>
              <span className="mt-0.5 block truncate text-[13.5px] text-faint">Notes, links and files, just for you</span>
            </span>
          </button>
        )}
        {!loaded ? <RowSkeletons /> : error ? (
          <EmptyState title="Couldn’t load your chats">Check your connection and reload the page. If this keeps happening, confirm that Firestore rules and indexes are deployed.</EmptyState>
        ) : visible.length === 0 ? (
          <EmptyState icon={query ? Search : MessagesSquare} title={query ? 'No matches' : filter === 'all' ? 'No conversations yet' : 'Nothing here'}
            action={!query && filter === 'all' && <Link href="/chats/new" className={buttonClass('primary', 'sm')}><MessageSquarePlus className="size-4" />New conversation</Link>}>
            {query ? `No conversation is named “${query}”.` : EMPTY[filter]}
          </EmptyState>
        ) : (
          <ul className="space-y-0.5">
            {visible.map((entry) => (
              <li key={entry.conversation.id}>
                <ListRow entry={entry} uid={uid} query={query} selected={selected === entry.conversation.id}
                  senderName={displayNameOf(senders[entry.conversation.lastMessage?.senderId ?? ''])}
                  onMenu={(x, y) => setMenu({ entry, anchor: { x, y } })} />
              </li>
            ))}
          </ul>
        )}
        {conversations.length >= pageSize && (
          <button type="button" onClick={loadMoreConversations} className="mt-1 h-11 w-full rounded-control text-[13.5px] font-medium text-muted hover:bg-hover">Load more conversations</button>
        )}
      </ListFrame>
      {menu && <ContextMenu anchor={menu.anchor} items={items(menu.entry)} label={`Actions for ${menu.entry.title}`} onClose={() => setMenu(null)} />}
      {searchingMessages && <GlobalSearch initialQuery={query.trim()} onClose={() => setSearchingMessages(false)} />}
      {muting && <MuteDialog title={muting.title} onPick={(patch) => void update(muting.conversation.id, patch)} onClose={() => setMuting(null)} />}
    </>
  );
}

function ListRow({ entry, uid, query, selected, senderName, onMenu }: {
  entry: Entry; uid: string; query: string; selected: boolean; senderName: string;
  onMenu: (x: number, y: number) => void;
}) {
  const { conversation: c, state } = entry;
  const draft = useDrafts((d) => d[c.id]);
  const presence = usePresence(entry.peerId);
  const longPress = useLongPress(onMenu);
  const last = c.lastMessage;
  const prefix = !last || last.type === 'system' || c.type === 'saved' ? '' : last.senderId === uid ? 'You: ' : c.type === 'group' ? `${senderName.split(' ')[0]}: ` : '';
  return (
    <div {...longPress} style={{ WebkitTouchCallout: 'none' }}>
      <ConversationRow
        href={`/chats/${c.id}`} title={entry.title} seed={entry.peerId ?? c.id} avatarUrl={entry.avatarUrl} query={query}
        preview={draft?.trim() && !selected ? <><span className="font-medium text-accent-text">Draft: </span>{draft}</> : last ? prefix + last.text : c.type === 'saved' ? 'Notes, links and files, just for you' : 'No messages yet'}
        time={last ? formatListTime(c.lastActivityAt) : ''} unread={selected ? 0 : entry.unread} markedUnread={state.markedUnread}
        pinned={state.pinned} muted={state.muted} archived={state.archived} online={presence?.online} saved={c.type === 'saved'} selected={selected}
        onContextMenu={(e) => { e.preventDefault(); const r = e.currentTarget.getBoundingClientRect(); onMenu(e.clientX || r.left + 60, e.clientY || r.top + 30); }}
      />
    </div>
  );
}
