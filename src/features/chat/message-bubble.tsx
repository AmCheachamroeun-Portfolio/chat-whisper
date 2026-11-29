import { AlertCircle, Check, CheckCheck, Clock, CornerUpRight } from 'lucide-react';
import type { ReactNode } from 'react';
import type { Message } from '@/types/models';
import { cn } from '@/utils/cn';
import { formatTime } from '@/utils/format';
import { highlightSegments, linkSegments } from '@/utils/text';
import type { Delivery } from './model';

export function MessageText({ text, query = '' }: { text: string; query?: string }) {
  return (
    <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">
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
  if (delivery.state === 'failed') return <AlertCircle className={cn(icon, 'text-danger')} aria-label="Not sent" />;
  if (delivery.state === 'sending') return <Clock className={icon} aria-label="Sending" />;
  if (delivery.state === 'read') return <CheckCheck className={cn(icon, 'text-accent-text')} aria-label={group ? 'Read by everyone' : 'Read'} />;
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
  return (
    <div id={`m-${message.id}`} className={cn('group/message flex gap-2.5', own ? 'justify-end' : 'justify-start', first ? 'mt-3.5' : 'mt-[3px]')}>
      {p.group && !own && <div className="w-8 shrink-0 self-end">{last ? p.avatar : null}</div>}
      <div className={cn('flex max-w-[min(34rem,82%)] min-w-0 flex-col', own ? 'items-end' : 'items-start')}>
        {showName && <span className="mb-1 ml-1 text-[12.5px] font-semibold text-muted">{p.senderName}</span>}
        <div className={cn('flex max-w-full items-center gap-1', own && 'flex-row-reverse')}>
          <div
            {...p.bubbleProps}
            className={cn(
              'max-w-full min-w-0 rounded-bubble border px-3 pt-2 pb-1.5 transition-shadow',
              own ? 'border-own-line bg-own' : 'border-line bg-surface',
              first && (own ? 'rounded-tr-[5px]' : 'rounded-tl-[5px]'),
              deleted && 'border-dashed !bg-transparent text-faint',
              p.highlighted && 'ring-2 ring-accent',
            )}
          >
            {message.forwarded && !deleted && (
              <p className="mb-1 flex items-center gap-1 text-[12px] text-faint"><CornerUpRight className="size-3" aria-hidden="true" />Forwarded</p>
            )}
            {!deleted && p.quote}
            {deleted ? <p className="text-[14px] italic">Message deleted</p> : (
              <>
                {p.media}
                {message.text && <div className={cn(p.media ? 'mt-1.5' : '')}><MessageText text={message.text} query={p.query} /></div>}
              </>
            )}
            <div className="mt-0.5 flex items-center justify-end gap-1 text-[11px] leading-4 text-faint tabular-nums select-none">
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
