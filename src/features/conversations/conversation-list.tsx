'use client';

import { Archive, ArchiveRestore, Bell, BellOff, MailOpen, MessageSquarePlus, MessagesSquare, Pin, PinOff, Search, SquarePen } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { buttonClass } from '@/components/ui/button';
import { ContextMenu, type Anchor, type MenuItem } from '@/components/ui/menu';
import { EmptyState, RowSkeletons } from '@/components/ui/states';
import { useUid } from '@/features/auth/session';
import { useDrafts } from '@/features/chat/drafts';
import { filterConversations, type ConversationFilter } from '@/features/chat/model';
import { markRead, setConversationState } from '@/features/chat/repository';
import { displayNameOf, useProfiles } from '@/features/profile/profiles';
import { usePresence } from '@/features/presence/presence';
import { useLongPress } from '@/hooks/use-long-press';
import { toastError } from '@/stores/toast';
import { cn } from '@/utils/cn';
import { formatListTime } from '@/utils/format';
import { ConversationRow } from './conversation-row';
import { loadMoreConversations, useEntries, useWorkspace, type Entry } from './workspace';

const FILTERS: Array<[ConversationFilter, string]> = [['all', 'All'], ['unread', 'Unread'], ['groups', 'Groups'], ['archived', 'Archived']];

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
  const visible = filterConversations(entries, filter, query) as Entry[];
  const senders = useProfiles(entries.flatMap((e) => (e.conversation.type === 'group' && e.conversation.lastMessage ? [e.conversation.lastMessage.senderId] : [])));

  const items = (e: Entry): MenuItem[] => {
    const id = e.conversation.id;
    const set = (patch: Parameters<typeof setConversationState>[2]) =>
      setConversationState(uid, id, patch).catch(() => toastError(null, "Couldn't update this conversation."));
    const unread = e.unread > 0 || e.state.markedUnread;
    return [
      { label: e.state.pinned ? 'Unpin' : 'Pin', icon: e.state.pinned ? PinOff : Pin, onSelect: () => void set({ pinned: !e.state.pinned }) },
      { label: unread ? 'Mark as read' : 'Mark as unread', icon: MailOpen, onSelect: () => {
        void set({ markedUnread: !unread });
        if (e.unread > 0) markRead(id, uid, e.conversation.messageCount).catch(() => {});
      } },
      { label: e.state.muted ? 'Unmute' : 'Mute', icon: e.state.muted ? Bell : BellOff, onSelect: () => void set({ muted: !e.state.muted }) },
      { label: e.state.archived ? 'Restore' : 'Archive', icon: e.state.archived ? ArchiveRestore : Archive, onSelect: () => void set({ archived: !e.state.archived }) },
    ];
  };

  return (
    <div className="flex h-full min-h-0 flex-col bg-surface">
      <div className="pt-safe shrink-0 border-b border-line">
        <div className="flex h-15 items-center justify-between pr-2 pl-4">
          <h1 className="text-[20px] font-semibold">Chats</h1>
          <Link href="/chats/new" aria-label="New conversation" title="New conversation" className="flex size-10 items-center justify-center rounded-control text-accent-text hover:bg-hover">
            <SquarePen className="size-5" strokeWidth={1.75} />
          </Link>
        </div>
        <div className="px-3 pb-2">
          <label className="relative block">
            <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-faint" aria-hidden="true" />
            <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search conversations" aria-label="Search conversations"
              className="h-9.5 w-full rounded-control border border-transparent bg-raised pr-3 pl-9 text-[16px] outline-none placeholder:text-faint focus:border-accent md:text-[14px]" />
          </label>
          <div className="mt-2 flex gap-4 px-1" role="group" aria-label="Filter conversations">
            {FILTERS.map(([key, label]) => (
              <button key={key} type="button" aria-pressed={filter === key} onClick={() => setFilter(key)}
                className={cn('-mb-2 h-9 min-w-8 border-b-2 text-[13.5px] font-medium', filter === key ? 'border-accent text-ink' : 'border-transparent text-faint hover:text-ink')}>{label}</button>
            ))}
          </div>
        </div>
      </div>

      <nav aria-label="Conversations" className="scroll-area flex-1 p-1.5">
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
          <button type="button" onClick={loadMoreConversations} className="mt-1 h-11 w-full rounded-control text-[13.5px] font-medium text-muted hover:bg-raised">Load more conversations</button>
        )}
      </nav>
      {menu && <ContextMenu anchor={menu.anchor} items={items(menu.entry)} label={`Actions for ${menu.entry.title}`} onClose={() => setMenu(null)} />}
    </div>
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
  const prefix = !last || last.type === 'system' ? '' : last.senderId === uid ? 'You: ' : c.type === 'group' ? `${senderName.split(' ')[0]}: ` : '';
  return (
    <div {...longPress} style={{ WebkitTouchCallout: 'none' }}>
      <ConversationRow
        href={`/chats/${c.id}`} title={entry.title} seed={entry.peerId ?? c.id} avatarUrl={entry.avatarUrl} query={query}
        preview={draft?.trim() && !selected ? <><span className="font-medium text-accent-text">Draft: </span>{draft}</> : last ? prefix + last.text : 'No messages yet'}
        time={last ? formatListTime(c.lastActivityAt) : ''} unread={selected ? 0 : entry.unread} markedUnread={state.markedUnread}
        pinned={state.pinned} muted={state.muted} archived={state.archived} online={presence?.online} selected={selected}
        onContextMenu={(e) => { e.preventDefault(); const r = e.currentTarget.getBoundingClientRect(); onMenu(e.clientX || r.left + 60, e.clientY || r.top + 30); }}
      />
    </div>
  );
}
