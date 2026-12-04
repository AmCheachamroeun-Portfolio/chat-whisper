import { AlertCircle, Check, CheckCheck, Clock, CornerUpRight } from 'lucide-react';
import type { ReactNode } from 'react';
import type { Message } from '@/types/models';
import { cn } from '@/utils/cn';
import { formatTime } from '@/utils/format';
import { highlightSegments, linkSegments } from '@/utils/text';
import type { Delivery } from './model';

export function MessageText({ text, query = '' }: { text: string; query?: string }) {
  return (
    <p className="message-text whitespace-pre-wrap [overflow-wrap:anywhere]">
      {linkSegments(text).map((segment, i) => {
        const body = highlightSegments(segment.text, query).map((s, j) => (s.match ? <mark key={j}>{s.text}</mark> : <span key={j}>{s.text}</span>));
        return segment.href ? (
          <a key={i} href={segment.href} target="_blank" rel="noopener noreferrer nofollow" className="text-accent-text underline underline-offset-2">{body}</a>
        ) : (
          <span key={i}>{body}</span>
        );
      })}
    </p>
  );
}

function Receipt({ delivery, group }: { delivery: Delivery; group: boolean }) {
  const icon = 'size-3.5';
  if (delivery.state === 'failed') return <AlertCircle className={icon} aria-label="Not sent" />;
  if (delivery.state === 'sending') return <Clock className={icon} aria-label="Sending" />;
  if (delivery.state === 'read') return <CheckCheck className={cn(icon, 'text-[#a6ecff]')} aria-label={group ? 'Read by everyone' : 'Read'} />;
  return (
    <>
      <Check className={icon} aria-label="Sent" />
      {group && delivery.readBy.length > 0 && <span>Read by {delivery.readBy.length}</span>}
    </>
  );
}

export interface MessageBubbleProps {
  message: Message;
  own: boolean;
  first: boolean;
  last: boolean;
  group?: boolean;
  senderName?: string;
  avatar?: ReactNode;
  quote?: ReactNode;
  media?: ReactNode;
  delivery?: Delivery;
  reactions?: ReactNode;
  actions?: ReactNode;
  footer?: ReactNode;
  query?: string;
  highlighted?: boolean;
  bubbleProps?: React.HTMLAttributes<HTMLDivElement>;
}

export function MessageBubble(p: MessageBubbleProps) {
  const { message, own, first, last } = p;
  const deleted = message.deletedAt !== null;
  const showName = p.group && !own && first;
  // A photo or video reaches the edges of its bubble; words and files sit inside it.
  const photo = !deleted && (message.type === 'image' || message.type === 'video') && !!p.media;
  return (
    <div id={`m-${message.id}`} data-first={first || undefined} className={cn('message-row group/message flex gap-2', own ? 'justify-end' : 'justify-start', first ? 'mt-3' : 'mt-0.5')}>
      {p.group && !own && <div className="w-8 shrink-0 self-end">{last ? p.avatar : null}</div>}
      <div className={cn('flex max-w-[min(34rem,84%)] min-w-0 flex-col', own ? 'items-end' : 'items-start')}>
        {showName && <span className="mb-1 ml-3 text-[12px] font-semibold text-muted">{p.senderName}</span>}
        <div className={cn('relative flex max-w-full items-center gap-1.5', own && 'flex-row-reverse')}>
          <div
            {...p.bubbleProps}
            className={cn(
              'max-w-full min-w-0 rounded-bubble shadow-bubble transition-shadow',
              photo ? 'w-[20.5rem] p-1' : 'bubble-pad px-3.5 pt-2 pb-1.5',
              deleted ? 'border border-dashed border-line-strong bg-surface/80 text-faint shadow-none'
                : own ? 'bubble-own' : 'bg-other',
              !first && (own ? 'rounded-tr-[7px]' : 'rounded-tl-[7px]'),
              !last && (own ? 'rounded-br-[7px]' : 'rounded-bl-[7px]'),
              p.highlighted && 'ring-2 ring-accent-text ring-offset-2 ring-offset-transparent',
            )}
          >
            {message.forwarded && !deleted && (
              <p className={cn('mb-1 flex items-center gap-1 text-[12px] text-faint', photo && 'px-2.5 pt-1')}><CornerUpRight className="size-3" aria-hidden="true" />Forwarded</p>
            )}
            {!deleted && p.quote}
            {deleted ? <p className="text-[14px] italic">Message deleted</p> : (
              <>
                {p.media}
                {message.text && <div className={cn(!!p.media && 'mt-1.5', photo && 'px-2.5')}><MessageText text={message.text} query={p.query} /></div>}
              </>
            )}
            <div className={cn('mt-0.5 flex items-center justify-end gap-1 text-[11px] leading-4 text-faint tabular-nums select-none', photo && 'px-2 pb-0.5')}>
              {message.editedAt && !deleted && <span>edited</span>}
              <time dateTime={new Date(message.createdAt).toISOString()}>{formatTime(message.createdAt)}</time>
              {own && !deleted && p.delivery && <Receipt delivery={p.delivery} group={!!p.group} />}
            </div>
          </div>
          {p.actions}
        </div>
        {p.reactions}
        {p.footer}
      </div>
    </div>
  );
}
