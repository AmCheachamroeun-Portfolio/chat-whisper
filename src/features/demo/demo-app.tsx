'use client';

import { Keyboard, MailOpen, Palette, Pin, PinOff, Archive, ArchiveRestore, Bell, BellOff, Search, MessagesSquare } from 'lucide-react';
import Link from 'next/link';
import { useCallback, useState } from 'react';
import { LogoMark } from '@/components/shared/logo';
import { buttonClass, IconButton } from '@/components/ui/button';
import { ConfirmDialog, Dialog } from '@/components/ui/dialog';
import { ContextMenu, type Anchor, type MenuItem } from '@/components/ui/menu';
import { EmptyState } from '@/components/ui/states';
import { filterConversations, firstUnreadId, type ConversationFilter } from '@/features/chat/model';
import { ConversationRow } from '@/features/conversations/conversation-row';
import { ListFrame, NEW_BUTTON } from '@/features/conversations/list-frame';
import { MediaProvider } from '@/features/media/media-context';
import { AppearanceControls } from '@/features/settings/appearance-controls';
import { ShortcutHint } from '@/features/shortcuts/shortcut-hint';
import { ShortcutLayer } from '@/features/shortcuts/shortcut-layer';
import { openShortcutHelp } from '@/features/shortcuts/store';
import { useViewportHeight } from '@/hooks/use-viewport-height';
import type { Message } from '@/types/models';
import { cn } from '@/utils/cn';
import { formatListTime } from '@/utils/format';
import { DemoThread } from './demo-thread';
import { createDemo, DEMO_PROFILES, DEMO_UID, updateChat, type DemoChat } from './model';
import { useDemoActions } from './use-demo-actions';

/** The whole app experience with local, fictional data: no account, no network writes. */
export function DemoApp() {
  const [chats, setChats] = useState<DemoChat[]>(() => createDemo(Date.now()));
  const [openId, setOpenId] = useState<string | null>(() => (window.matchMedia('(min-width: 48rem)').matches ? 'hikers' : null));
  const [filter, setFilter] = useState<ConversationFilter>('all');
  const [query, setQuery] = useState('');
  const [menu, setMenu] = useState<{ chat: DemoChat; anchor: Anchor } | null>(null);
  const [appearance, setAppearanceOpen] = useState(false);
  const [removing, setRemoving] = useState<{ chatId: string; message: Message } | null>(null);
  const actions = useDemoActions(setChats, openId);
  useViewportHeight();

  const open = chats.find((c) => c.conversation.id === openId);
  const visible = filterConversations(chats, filter, query) as DemoChat[];

  const select = useCallback((id: string) => setOpenId(id), []);

  const rowItems = (chat: DemoChat): MenuItem[] => {
    const id = chat.conversation.id;
    const set = (patch: Partial<DemoChat['state']>) => setChats((all) => updateChat(all, id, (c) => ({ ...c, state: { ...c.state, ...patch } })));
    const unread = chat.unread > 0 || chat.state.markedUnread;
    return [
      { label: chat.state.pinned ? 'Unpin' : 'Pin', icon: chat.state.pinned ? PinOff : Pin, onSelect: () => set({ pinned: !chat.state.pinned }) },
      { label: unread ? 'Mark as read' : 'Mark as unread', icon: MailOpen, onSelect: () => setChats((all) => updateChat(all, id, (c) => ({ ...c, unread: 0, state: { ...c.state, markedUnread: !unread } }))) },
      { label: chat.state.muted ? 'Unmute' : 'Mute', icon: chat.state.muted ? Bell : BellOff, onSelect: () => set({ muted: !chat.state.muted }) },
      { label: chat.state.archived ? 'Restore' : 'Archive', icon: chat.state.archived ? ArchiveRestore : Archive, onSelect: () => set({ archived: !chat.state.archived }) },
    ];
  };

  return (
    <MediaProvider source={actions.media}>
      <div className="fixed inset-x-0 top-0 flex h-[var(--app-height,100dvh)] flex-col overflow-hidden">
        <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:top-3 focus:left-3 focus:z-50 focus:rounded-control focus:bg-surface focus:px-3 focus:py-2 focus:shadow-float">Skip to content</a>
        <header className="pt-safe shrink-0 px-2 md:px-2.5">
          <div className="glass mt-2 flex items-center gap-2 rounded-full py-1.5 pr-1.5 pl-2.5 md:mt-2.5">
            <Link href="/" aria-label="ChatWhisper home" className="shrink-0 rounded-[34%]"><LogoMark size={30} /></Link>
            <p className="min-w-0 flex-1 text-[13px] leading-snug text-muted">
              <strong className="font-semibold text-ink">Demo.</strong>{' '}
              <span className="max-sm:hidden">Fictional people and automatic replies. Nothing leaves this tab.</span>
              <span className="sm:hidden">Nothing is sent.</span>
            </p>
            <Link href="/sign-up" className={cn(buttonClass('primary', 'sm'), '!h-8 !rounded-full')}>Create account</Link>
            <Link href="/" className={cn(buttonClass('ghost', 'sm'), '!h-8 !rounded-full')}><span>Exit<span className="max-sm:hidden"> demo</span></span></Link>
          </div>
        </header>

        <div className="flex min-h-0 flex-1 pt-2 md:gap-2.5 md:p-2.5">
          <div className={cn('w-full min-w-0 md:w-[18.75rem] md:shrink-0 xl:w-[21rem]', open && 'hidden md:block')}>
            <ListFrame query={query} onQuery={setQuery} filter={filter} onFilter={setFilter}
              action={(
                <div className="flex gap-1.5">
                  <IconButton label="Keyboard shortcuts" className="pointer-coarse:hidden" onClick={openShortcutHelp}><Keyboard className="size-5" strokeWidth={1.75} /></IconButton>
                  <button type="button" aria-label="Appearance" title="Appearance" className={NEW_BUTTON} onClick={() => setAppearanceOpen(true)}><Palette className="size-[19px]" strokeWidth={1.75} /></button>
                </div>
              )}>
              {visible.length === 0 ? (
                <EmptyState icon={query ? Search : MessagesSquare} title={query ? 'No matches' : 'Nothing here'}>
                  {query ? `No conversation is named “${query}”.` : 'Conversations that match this filter appear here.'}
                </EmptyState>
              ) : (
                <ul className="space-y-0.5">
                  {visible.map((chat) => {
                    const id = chat.conversation.id;
                    const last = chat.conversation.lastMessage;
                    const prefix = !last ? '' : last.senderId === DEMO_UID ? 'You: ' : chat.conversation.type === 'group' ? `${DEMO_PROFILES[last.senderId]!.displayName.split(' ')[0]}: ` : '';
                    return (
                      <li key={id}>
                        <ConversationRow
                          href={`/demo#${id}`} onSelect={() => select(id)} title={chat.title} seed={chat.peerId ?? id} query={query}
                          preview={last ? prefix + last.text : 'No messages yet'} time={formatListTime(chat.conversation.lastActivityAt)}
                          unread={openId === id ? 0 : chat.unread} markedUnread={chat.state.markedUnread} pinned={chat.state.pinned}
                          muted={chat.state.muted} archived={chat.state.archived} online={chat.peerId === 'mina'} selected={openId === id}
                          onContextMenu={(e) => { e.preventDefault(); const r = e.currentTarget.getBoundingClientRect(); setMenu({ chat, anchor: { x: e.clientX || r.left + 60, y: e.clientY || r.top + 30 } }); }}
                        />
                      </li>
                    );
                  })}
                </ul>
              )}
            </ListFrame>
          </div>
          <main id="main" className={cn('min-w-0 flex-1', open ? 'flex animate-screen md:!animate-none' : 'hidden md:flex')}>
            {open ? (
              <DemoThread
                key={open.conversation.id} chat={open} actions={actions}
                initialUnread={firstUnreadId(open.messages, open.members.find((m) => m.uid === DEMO_UID)!.lastReadAt, DEMO_UID, open.unread)}
                onBack={() => setOpenId(null)} onDelete={(message) => setRemoving({ chatId: open.conversation.id, message })}
              />
            ) : (
              <div className="panel-chat flex flex-1 flex-col items-center justify-center">
                <div className="glass rounded-[28px] px-10 py-8 text-center"><p className="text-[17px] font-semibold">Select a conversation</p></div>
                <ShortcutHint />
              </div>
            )}
          </main>
        </div>
      </div>
      {menu && <ContextMenu anchor={menu.anchor} items={rowItems(menu.chat)} label={`Actions for ${menu.chat.title}`} onClose={() => setMenu(null)} />}
      {appearance && (
        <Dialog open onClose={() => setAppearanceOpen(false)} title="Appearance">
          <div className="space-y-5"><AppearanceControls /></div>
        </Dialog>
      )}
      <ConfirmDialog open={!!removing} title="Delete message?" confirmLabel="Delete for everyone" onClose={() => setRemoving(null)}
        body="In the app this removes the message and any attachment for everyone in the conversation."
        onConfirm={() => { actions.remove(removing!.chatId, removing!.message.id); setRemoving(null); }} />
      <ShortcutLayer home="/demo" />
    </MediaProvider>
  );
}
