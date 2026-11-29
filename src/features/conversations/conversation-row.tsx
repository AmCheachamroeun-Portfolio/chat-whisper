import { Archive, BellOff, Pin } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { Avatar } from '@/components/ui/avatar';
import { cn } from '@/utils/cn';
import { highlightSegments } from '@/utils/text';

export interface ConversationRowProps {
  href: string;
  title: string;
  seed: string;
  avatarUrl?: string | null;
  preview: ReactNode;
  time: string;
  unread: number;
  markedUnread?: boolean;
  pinned?: boolean;
  muted?: boolean;
  archived?: boolean;
  online?: boolean;
  selected?: boolean;
  query?: string;
  onContextMenu?: (event: React.MouseEvent) => void;
}

export function Highlight({ text, query }: { text: string; query: string }) {
  return <>{highlightSegments(text, query).map((s, i) => (s.match ? <mark key={i}>{s.text}</mark> : <span key={i}>{s.text}</span>))}</>;
}

export function ConversationRow(p: ConversationRowProps) {
  const isUnread = p.unread > 0 || p.markedUnread;
  return (
    <Link
      href={p.href}
      onContextMenu={p.onContextMenu}
      aria-current={p.selected ? 'page' : undefined}
      className={cn(
        'relative flex min-h-[68px] items-center gap-3 rounded-surface px-3 py-2.5 transition-colors',
        p.selected ? 'bg-raised' : 'hover:bg-raised/70',
      )}
    >
      {/* A slim ember bar marks the open conversation. */}
      {p.selected && <span aria-hidden="true" className="absolute top-4 bottom-4 left-0 w-[3px] rounded-r-full bg-accent" />}
      <Avatar name={p.title} src={p.avatarUrl} seed={p.seed} online={p.online} />
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline gap-2">
          <span className={cn('min-w-0 flex-1 truncate', isUnread ? 'font-semibold' : 'font-medium')}>
            <Highlight text={p.title} query={p.query ?? ''} />
          </span>
          <span className={cn('shrink-0 text-[12px] tabular-nums', isUnread ? 'font-medium text-accent-text' : 'text-faint')}>{p.time}</span>
        </span>
        <span className="mt-0.5 flex items-center gap-1.5">
          <span className={cn('min-w-0 flex-1 truncate text-[13.5px]', isUnread ? 'text-ink' : 'text-faint')}>{p.preview}</span>
          {p.muted && <BellOff className="size-3.5 shrink-0 text-faint" aria-label="Muted" />}
          {p.archived && <Archive className="size-3.5 shrink-0 text-faint" aria-label="Archived" />}
          {p.pinned && !isUnread && <Pin className="size-3.5 shrink-0 text-faint" aria-label="Pinned" />}
          {p.unread > 0 ? (
            <span className={cn('flex h-[19px] min-w-[19px] shrink-0 items-center justify-center rounded-[6px] px-1.5 text-[11.5px] font-semibold tabular-nums', p.muted ? 'bg-line-strong text-ink' : 'bg-accent text-accent-ink')}>
              {p.unread > 99 ? '99+' : p.unread}
              <span className="sr-only"> unread</span>
            </span>
          ) : p.markedUnread ? (
            <span className="size-2.5 shrink-0 rounded-[3px] bg-accent"><span className="sr-only">Marked unread</span></span>
          ) : null}
        </span>
      </span>
    </Link>
  );
}
