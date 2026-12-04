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
  /** Saved Messages: shown with a bookmark. */
  saved?: boolean;
  selected?: boolean;
  query?: string;
  onContextMenu?: (event: React.MouseEvent) => void;
  /** Opens the conversation in place instead of following the link (the demo). */
  onSelect?: () => void;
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
      onClick={p.onSelect && ((e) => { e.preventDefault(); p.onSelect!(); })}
      aria-current={p.selected ? 'page' : undefined}
      className={cn(
        'chat-row flex min-h-[68px] items-center gap-3 rounded-surface px-2.5 py-2.5 transition-colors',
        p.selected ? 'row-selected max-md:bg-hover' : 'hover:bg-hover',
      )}
    >
      <Avatar name={p.title} src={p.avatarUrl} seed={p.seed} online={p.online} saved={p.saved} />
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
            <span className={cn('row-badge flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full px-1.5 text-[11.5px] font-semibold tabular-nums', p.muted ? 'bg-line-strong text-ink' : 'bg-accent text-accent-ink')}>
              {p.unread > 99 ? '99+' : p.unread}
              <span className="sr-only"> unread</span>
            </span>
          ) : p.markedUnread ? (
            <span className="row-badge size-2.5 shrink-0 rounded-full bg-accent"><span className="sr-only">Marked unread</span></span>
          ) : null}
        </span>
      </span>
    </Link>
  );
}
