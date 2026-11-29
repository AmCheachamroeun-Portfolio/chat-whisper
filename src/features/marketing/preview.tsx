import { ArrowUp, FileText, Search, SquarePen } from 'lucide-react';
import { Avatar } from '@/components/ui/avatar';
import { MessageBubble } from '@/features/chat/message-bubble';
import { ConversationRow } from '@/features/conversations/conversation-row';
import type { Message } from '@/types/models';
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
  return (
    <figure aria-label="Preview of ChatWhisper showing a conversation list and a group conversation with fictional people" className="m-0">
      <div inert className="flex h-[540px] md:h-[600px] overflow-hidden rounded-[18px] border border-line-strong bg-canvas text-left shadow-float">
        <div className="hidden w-72 shrink-0 flex-col border-r border-line bg-surface md:flex">
          <div className="flex h-15 items-center justify-between border-b border-line px-4">
            <span className="text-[19px] font-semibold">Chats</span>
            <SquarePen className="size-5 text-accent-text" strokeWidth={1.75} />
          </div>
          <div className="m-2.5 mb-1 flex h-9 items-center gap-2 rounded-control bg-raised px-3 text-[13.5px] text-faint">
            <Search className="size-4" />Search conversations
          </div>
          <div className="space-y-0.5 p-1.5">
            {ROWS.map((row) => <ConversationRow key={row.title} href="/" seed={row.title} {...row} />)}
          </div>
        </div>
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="flex h-15 shrink-0 items-center gap-3 border-b border-line bg-surface px-4">
            <Avatar name="Weekend hikers" seed="Weekend hikers" size={38} />
            <div>
              <p className="text-[15px] leading-5 font-semibold">Weekend hikers</p>
              <p className="text-[12.5px] text-faint">4 members</p>
            </div>
          </div>
          <div className="flex min-h-0 flex-1 flex-col justify-end overflow-hidden px-3 pb-4 md:px-5">
            <div className="hidden md:block">
              <MessageBubble group own={false} first last senderName="Mina Okafor" avatar={<Avatar name="Mina Okafor" size={32} />}
                message={message('1', 'mina', 'The forecast looks clear for Saturday. Early start?', at(9, 31))} />
            </div>
            <MessageBubble group own first last
              message={message('2', 'you', 'Yes. Seven at the north gate works for me.', at(9, 33))}
              delivery={{ state: 'read', readBy: ['mina', 'dara', 'sam'] }}
              reactions={<span className="mt-1 flex h-7 items-center gap-1 rounded-[8px] border border-line bg-surface px-1.5 text-[13px]">👍 <span className="text-[12px] text-muted">3</span></span>} />
            <MessageBubble group own={false} first last={false} senderName="Dara Sok"
              message={message('3', 'dara', '', at(9, 40), { type: 'file' })}
              media={(
                <span className="flex w-60 max-w-full items-center gap-3 rounded-[9px] bg-canvas/70 p-2.5">
                  <span className="flex size-10 shrink-0 items-center justify-center rounded-[8px] bg-accent-soft text-accent-text"><FileText className="size-5" strokeWidth={1.7} /></span>
                  <span><span className="block text-[14px] font-medium">ridge-route.pdf</span><span className="block text-[12px] text-faint">240 KB</span></span>
                </span>
              )} />
            <MessageBubble group own={false} first={false} last senderName="Dara Sok" avatar={<Avatar name="Dara Sok" size={32} />}
              message={message('4', 'dara', 'I’ll bring the map', at(9, 44))}
              quote={(
                <span className="mb-1.5 block rounded-[7px] border-l-[3px] border-accent bg-canvas/60 px-2.5 py-1.5 text-[13px]">
                  <span className="block font-semibold text-accent-text">You</span>
                  <span className="text-muted">Seven at the north gate works for me.</span>
                </span>
              )} />
          </div>
          <div className="flex shrink-0 items-center gap-2 border-t border-line bg-surface p-3">
            <span className="flex h-10 flex-1 items-center rounded-[11px] border border-line-strong bg-canvas px-3 text-faint">Write a message</span>
            <span className="flex size-10 items-center justify-center rounded-[11px] bg-accent text-accent-ink"><ArrowUp className="size-5" strokeWidth={2.25} /></span>
          </div>
        </div>
      </div>
      <figcaption className="mt-3 text-center text-[13px] text-faint">Shown with fictional people and messages.</figcaption>
    </figure>
  );
}
