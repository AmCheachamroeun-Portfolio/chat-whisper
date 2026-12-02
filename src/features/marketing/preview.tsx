import { ArrowUp, Bell, FileText, MessageCircle, PanelRight, Plus, Search, Settings, Smile, SquarePen, Users } from 'lucide-react';
import { LogoMark } from '@/components/shared/logo';
import { Avatar } from '@/components/ui/avatar';
import { MessageBubble } from '@/features/chat/message-bubble';
import { ConversationRow } from '@/features/conversations/conversation-row';
import type { Message } from '@/types/models';
import { cn } from '@/utils/cn';
import { formatTime } from '@/utils/format';

/** Fictional people and messages, rendered with the same components the app uses. */
const at = (hour: number, minute: number) => new Date(2026, 0, 12, hour, minute).getTime();

const message = (id: string, senderId: string, text: string, createdAt: number, extra: Partial<Message> = {}): Message => ({
  id: `preview-${id}`, senderId, type: 'text', text, createdAt, editedAt: null, deletedAt: null, replyTo: null,
  forwarded: false, attachment: null, reactions: {}, system: null, pending: false, ...extra,
});

const ROWS = [
  { title: 'Weekend hikers', preview: 'Dara: I’ll bring the map', time: formatTime(at(9, 44)), unread: 0, pinned: true, selected: true },
  { title: 'Mina Okafor', preview: 'That photo is lovely', time: formatTime(at(9, 12)), unread: 2, online: true },
  { title: 'Studio team', preview: 'You: Draft is in the folder', time: formatTime(at(8, 30)), unread: 0 },
  { title: 'Jonas Lindqvist', preview: 'Voice message', time: 'Sun', unread: 0, muted: true },
  { title: 'Amara Diallo', preview: 'See you on Thursday', time: 'Sat', unread: 0 },
];

export function AppPreview() {
  const railIcon = 'flex size-10 items-center justify-center rounded-[14px] text-muted';
  return (
    <figure aria-label="Preview of ChatWhisper showing a conversation list and a group conversation with fictional people" className="m-0">
      <div inert className="flex h-[34rem] gap-2.5 overflow-hidden rounded-[32px] border border-line bg-canvas bg-[image:var(--wallpaper-image)] bg-cover bg-center p-2.5 text-left shadow-float md:h-[39rem]">
        <div className="glass hidden w-16 shrink-0 flex-col items-center gap-2 rounded-panel py-3 lg:flex">
          <span className="mb-3"><LogoMark size={34} /></span>
          <span className={cn(railIcon, 'bg-accent !text-accent-ink')}><MessageCircle className="size-5" /></span>
          <span className={railIcon}><Users className="size-5" strokeWidth={1.7} /></span>
          <span className={railIcon}><Bell className="size-5" strokeWidth={1.7} /></span>
          <span className="flex-1" />
          <span className={railIcon}><Settings className="size-5" strokeWidth={1.7} /></span>
          <Avatar name="Sam Rivera" size={36} />
        </div>
        <div className="panel hidden w-72 shrink-0 flex-col md:flex">
          <div className="flex h-15 items-center justify-between pr-3 pl-4">
            <span className="text-[21px] font-bold">Chats</span>
            <span className="flex size-9 items-center justify-center rounded-full bg-accent-soft text-accent-text"><SquarePen className="size-[18px]" strokeWidth={1.75} /></span>
          </div>
          <div className="mx-3 mb-1 flex h-9.5 items-center gap-2.5 rounded-full border border-line bg-surface/85 px-3.5 text-[13.5px] text-faint">
            <Search className="size-4" />Search conversations
          </div>
          <div className="space-y-0.5 p-1.5">
            {ROWS.map((row) => <ConversationRow key={row.title} href="/" seed={row.title} {...row} />)}
          </div>
        </div>
        <div className="panel-chat relative flex min-w-0 flex-1 flex-col overflow-hidden max-md:rounded-panel">
          <div className="glass absolute inset-x-2 top-2 z-10 flex h-15 items-center gap-3 rounded-[19px] px-3">
            <Avatar name="Weekend hikers" seed="Weekend hikers" size={40} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-[15px] leading-5 font-semibold">Weekend hikers</p>
              <p className="text-[12.5px] text-faint">4 members</p>
            </div>
            <Search className="size-5 text-muted" strokeWidth={1.75} />
            <PanelRight className="mx-1.5 size-5 text-muted" strokeWidth={1.75} />
          </div>
          <div className="flex min-h-0 flex-1 flex-col justify-end overflow-hidden px-3 pb-[4.5rem] md:px-5">
            <MessageBubble group own={false} first last senderName="Mina Okafor" avatar={<Avatar name="Mina Okafor" size={32} />}
              message={message('1', 'mina', 'The forecast looks clear for Saturday. Early start?', at(9, 31))} />
            <MessageBubble group own first last
              message={message('2', 'you', 'Yes. Seven at the north gate works for me.', at(9, 33))}
              delivery={{ state: 'read', readBy: ['mina', 'dara', 'sam'] }}
              reactions={<span className="relative z-[1] -mt-1 mr-2 flex h-7 items-center gap-1 rounded-full border border-line bg-surface px-2 text-[13px] shadow-bubble">👍 <span className="text-[12px] text-muted">3</span></span>} />
            <MessageBubble group own={false} first last={false} senderName="Dara Sok"
              message={message('3', 'dara', '', at(9, 40), { type: 'file' })}
              media={(
                <span className="flex w-60 max-w-full items-center gap-3 rounded-[14px] bg-canvas/75 p-2.5">
                  <span className="flex size-11 shrink-0 items-center justify-center rounded-[12px] bg-accent-soft text-accent-text"><FileText className="size-5" strokeWidth={1.7} /></span>
                  <span><span className="block text-[14px] font-medium">ridge-route.pdf</span><span className="block text-[12px] text-faint">240 KB</span></span>
                </span>
              )} />
            <MessageBubble group own={false} first={false} last senderName="Dara Sok" avatar={<Avatar name="Dara Sok" size={32} />}
              message={message('4', 'dara', 'I’ll bring the map', at(9, 44))}
              quote={(
                <span className="mb-1.5 block rounded-[10px] border-l-[3px] border-accent bg-canvas px-2.5 py-1.5 text-[13px]">
                  <span className="block font-semibold text-accent-text">You</span>
                  <span className="text-muted">Seven at the north gate works for me.</span>
                </span>
              )} />
          </div>
          <div className="glass absolute inset-x-2 bottom-2 flex items-center gap-1.5 rounded-[24px] p-1.5 md:inset-x-3 md:bottom-3">
            <span className="flex size-10 shrink-0 items-center justify-center text-muted"><Plus className="size-[22px]" strokeWidth={1.75} /></span>
            <span className="flex h-10 min-w-0 flex-1 items-center justify-between rounded-[20px] border border-line bg-surface/90 pr-2.5 pl-3.5 text-faint">
              <span className="truncate">Write a message</span><Smile className="size-5 shrink-0" strokeWidth={1.75} />
            </span>
            <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-accent text-accent-ink"><ArrowUp className="size-5" strokeWidth={2.25} /></span>
          </div>
        </div>
      </div>
      <figcaption className="mt-3.5 text-center text-[13px] text-muted">Shown with fictional people and messages.</figcaption>
    </figure>
  );
}
