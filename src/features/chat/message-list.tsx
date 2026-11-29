'use client';

import { ArrowDown, Copy, CornerUpRight, MoreHorizontal, Pencil, Reply, RotateCcw, SmilePlus, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Avatar } from '@/components/ui/avatar';
import { ContextMenu, type Anchor, type MenuItem } from '@/components/ui/menu';
import { Spinner } from '@/components/ui/spinner';
import { useUid } from '@/features/auth/session';
import { canModerateMessage } from '@/features/groups/permissions';
import { ImageViewer, MessageMedia } from '@/features/media/message-media';
import { displayNameOf } from '@/features/profile/profiles';
import { useLongPress } from '@/hooks/use-long-press';
import { REACTIONS } from '@/lib/constants';
import { toast, toastError } from '@/stores/toast';
import type { Attachment, Conversation, Member, Message, PublicProfile } from '@/types/models';
import { cn } from '@/utils/cn';
import { formatDayLabel } from '@/utils/format';
import { MessageBubble } from './message-bubble';
import { buildTimeline, deliveryOf, previewText } from './model';
import { discard, retry } from './outbox';
import { setReaction } from './repository';
import { systemText } from './system-text';

const NEAR_BOTTOM_PX = 96;

export interface MessageListProps {
  conversation: Conversation;
  messages: Message[];
  members: Member[];
  profiles: Record<string, PublicProfile | null>;
  unreadFrom: string | null;
  hasMore: boolean;
  loadingOlder: boolean;
  jumpTo: { id: string; at: number } | null;
  scrollSignal: number;
  onLoadOlder: () => void;
  onBottomChange: (atBottom: boolean) => void;
  onReply: (m: Message) => void;
  onEdit: (m: Message) => void;
  onDelete: (m: Message) => void;
  onForward: (m: Message) => void;
}

export function MessageList(p: MessageListProps) {
  const uid = useUid();
  const group = p.conversation.type === 'group';
  const scroller = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const atBottom = useRef(true);
  const previous = useRef<{ firstId?: string; lastId?: string; height: number }>({ height: 0 });
  const [away, setAway] = useState(false);
  const [fresh, setFresh] = useState(0);
  const [highlight, setHighlight] = useState<string | null>(null);
  const [menu, setMenu] = useState<{ message: Message; anchor: Anchor } | null>(null);
  const [viewer, setViewer] = useState<Attachment | null>(null);
  const timeline = useMemo(() => buildTimeline(p.messages, p.unreadFrom), [p.messages, p.unreadFrom]);
  const byId = useMemo(() => new Map(p.messages.map((m) => [m.id, m])), [p.messages]);
  const myRole = p.members.find((m) => m.uid === uid)?.role ?? 'member';
  const { onBottomChange } = p;

  const toBottom = useCallback((smooth = false) => {
    const el = scroller.current;
    el?.scrollTo({ top: el.scrollHeight, behavior: smooth ? 'smooth' : 'auto' });
  }, []);

  const onScroll = () => {
    const el = scroller.current!;
    const bottom = el.scrollHeight - el.scrollTop - el.clientHeight < NEAR_BOTTOM_PX;
    if (bottom !== atBottom.current) {
      atBottom.current = bottom;
      onBottomChange(bottom);
      setAway(!bottom);
      if (bottom) setFresh(0);
    }
    if (el.scrollTop < 200 && p.hasMore && !p.loadingOlder) p.onLoadOlder();
  };

  // Keeps the reader's place when history is prepended, and follows new messages only when appropriate.
  useLayoutEffect(() => {
    const el = scroller.current!;
    const first = p.messages[0];
    const last = p.messages[p.messages.length - 1];
    const before = previous.current;
    if (!before.lastId && last) {
      const marker = el.querySelector<HTMLElement>('[data-unread-marker]');
      if (marker) el.scrollTop = marker.offsetTop - 60;
      else el.scrollTop = el.scrollHeight;
      const bottom = el.scrollHeight - el.scrollTop - el.clientHeight < NEAR_BOTTOM_PX;
      atBottom.current = bottom;
      onBottomChange(bottom);
      setAway(!bottom);
    } else if (first && before.firstId && first.id !== before.firstId && byId.has(before.firstId)) {
      el.scrollTop += el.scrollHeight - before.height;
    }
    if (before.lastId && last && last.id !== before.lastId) {
      if (atBottom.current || (last.senderId === uid && last.pending)) toBottom();
      else {
        const from = p.messages.findIndex((m) => m.id === before.lastId);
        if (from >= 0) setFresh((n) => n + p.messages.slice(from + 1).filter((m) => m.senderId !== uid).length);
      }
    }
    previous.current = { firstId: first?.id, lastId: last?.id, height: el.scrollHeight };
  }, [p.messages, byId, uid, toBottom, onBottomChange]);

  // Images, reactions and the keyboard change heights; stay pinned if already at the end.
  useEffect(() => {
    const observer = new ResizeObserver(() => {
      if (atBottom.current) toBottom();
      if (scroller.current) previous.current.height = scroller.current.scrollHeight;
    });
    observer.observe(content.current!);
    observer.observe(scroller.current!);
    return () => observer.disconnect();
  }, [toBottom]);

  useEffect(() => { if (p.scrollSignal) toBottom(); }, [p.scrollSignal, toBottom]);

  const jump = useCallback((id: string) => {
    const node = document.getElementById(`m-${id}`);
    if (!node) return toast('That message is further back. Scroll up to load it.');
    node.scrollIntoView({ block: 'center', behavior: 'smooth' });
    setHighlight(id);
    setTimeout(() => setHighlight((h) => (h === id ? null : h)), 1600);
  }, []);

  useEffect(() => {
    if (!p.jumpTo) return;
    const id = p.jumpTo.id;
    const frame = requestAnimationFrame(() => jump(id));
    return () => cancelAnimationFrame(frame);
  }, [p.jumpTo, jump]);

  const react = (m: Message, emoji: string) =>
    setReaction(p.conversation.id, m.id, uid, m.reactions[uid] === emoji ? null : emoji)
      .catch(() => toastError(null, "Couldn't add that reaction."));

  const copy = (text: string) =>
    navigator.clipboard.writeText(text).then(() => toast('Copied'), () => toastError(null, "Couldn't copy."));

  const itemsFor = (m: Message): MenuItem[] => {
    if (m.failed) {
      return [
        { label: 'Retry', icon: RotateCcw, onSelect: () => void retry(m.id) },
        ...(m.text ? [{ label: 'Copy text', icon: Copy, onSelect: () => void copy(m.text) }] : []),
        { label: 'Discard', icon: Trash2, danger: true, onSelect: () => void discard(m.id) },
      ];
    }
    const own = m.senderId === uid;
    const sent = !m.pending;
    const senderRole = p.members.find((x) => x.uid === m.senderId)?.role ?? null;
    const items: Array<MenuItem | false> = [
      sent && !p.conversation.locked && { label: 'Reply', icon: Reply, onSelect: () => p.onReply(m) },
      !!m.text && { label: 'Copy text', icon: Copy, onSelect: () => void copy(m.text) },
      sent && { label: 'Forward', icon: CornerUpRight, onSelect: () => p.onForward(m) },
      sent && own && !p.conversation.locked && m.type !== 'voice' && { label: 'Edit', icon: Pencil, onSelect: () => p.onEdit(m) },
      sent && (own || (group && canModerateMessage(myRole, senderRole))) && { label: 'Delete', icon: Trash2, danger: true, onSelect: () => p.onDelete(m) },
    ];
    return items.filter((i): i is MenuItem => !!i);
  };

  const openMenu = (message: Message, x: number, y: number) => {
    if (message.deletedAt === null) setMenu({ message, anchor: { x, y } });
  };

  return (
    <div className="relative min-h-0 flex-1">
      <div ref={scroller} onScroll={onScroll} className="scroll-area h-full [overflow-anchor:none]">
        <div ref={content} role="log" aria-label="Messages" aria-live="polite" aria-relevant="additions" className="mx-auto flex min-h-full max-w-3xl flex-col justify-end px-3 pt-2 pb-3 md:px-5">
          {p.hasMore && <div className="flex h-12 items-center justify-center text-faint">{p.loadingOlder ? <Spinner label="Loading earlier messages" /> : <button type="button" onClick={p.onLoadOlder} className="text-[13px] font-medium">Load earlier messages</button>}</div>}
          {timeline.map((item) => {
            if (item.kind === 'day') {
              return (
                <div key={item.key} className="mt-5 mb-1 flex items-center gap-3 text-[12px] font-medium text-faint">
                  <span className="h-px flex-1 bg-line" /><span>{formatDayLabel(item.at)}</span><span className="h-px flex-1 bg-line" />
                </div>
              );
            }
            if (item.kind === 'unread') {
              return (
                <div key={item.key} data-unread-marker role="separator" className="mt-4 flex items-center gap-3 text-[12px] font-semibold text-accent-text">
                  <span className="h-px flex-1 bg-accent/40" /><span>New messages</span><span className="h-px flex-1 bg-accent/40" />
                </div>
              );
            }
            if (item.kind === 'system') {
              return <p key={item.key} id={`m-${item.message.id}`} className="mx-auto mt-3.5 max-w-[85%] text-center text-[12.5px] text-faint">{systemText(item.message, uid, p.profiles)}</p>;
            }
            const m = item.message;
            return (
              <Row
                key={item.key} message={m} first={item.first} last={item.last} group={group} uid={uid}
                profiles={p.profiles} original={m.replyTo ? byId.get(m.replyTo.id) : undefined}
                delivery={m.senderId === uid ? deliveryOf(m, p.members, uid) : undefined}
                highlighted={highlight === m.id} canAct={!m.pending && !p.conversation.locked}
                onMenu={openMenu} onReact={react} onJump={jump} onReply={p.onReply} onOpenImage={setViewer}
              />
            );
          })}
        </div>
      </div>

      {away && (
        <button type="button" onClick={() => { toBottom(true); setFresh(0); }}
          className="animate-rise absolute right-4 bottom-3 flex h-10 min-w-10 items-center justify-center gap-1.5 rounded-control border border-line bg-surface px-2.5 text-[13px] font-semibold shadow-float"
          aria-label={fresh ? `${fresh} new messages, scroll to latest` : 'Scroll to latest messages'}>
          {fresh > 0 && <span className="text-accent-text">{fresh} new</span>}
          <ArrowDown className="size-4" />
        </button>
      )}

      {menu && (
        <ContextMenu
          anchor={menu.anchor} label="Message actions" items={itemsFor(menu.message)} onClose={() => setMenu(null)}
          header={!menu.message.pending && !p.conversation.locked ? (
            <div className="mb-1 flex gap-0.5 border-b border-line pb-1.5">
              {REACTIONS.map((emoji) => (
                <button key={emoji} type="button" role="menuitem" tabIndex={-1} aria-label={`React ${emoji}`}
                  onClick={() => { setMenu(null); void react(menu.message, emoji); }}
                  className={cn('flex size-9 items-center justify-center rounded-control text-[19px] hover:bg-hover focus:bg-hover', menu.message.reactions[uid] === emoji && 'bg-accent-soft')}>
                  {emoji}
                </button>
              ))}
            </div>
          ) : undefined}
        />
      )}
      {viewer && <ImageViewer attachment={viewer} onClose={() => setViewer(null)} />}
    </div>
  );
}

function Row({ message: m, first, last, group, uid, profiles, original, delivery, highlighted, canAct, onMenu, onReact, onJump, onReply, onOpenImage }: {
  message: Message; first: boolean; last: boolean; group: boolean; uid: string;
  profiles: Record<string, PublicProfile | null>;
  original: Message | undefined;
  delivery?: ReturnType<typeof deliveryOf>;
  highlighted: boolean; canAct: boolean;
  onMenu: (m: Message, x: number, y: number) => void;
  onReact: (m: Message, emoji: string) => void;
  onJump: (id: string) => void;
  onReply: (m: Message) => void;
  onOpenImage: (a: Attachment) => void;
}) {
  const own = m.senderId === uid;
  const sender = profiles[m.senderId];
  const longPress = useLongPress((x, y) => onMenu(m, x, y));
  const counts = Object.values(m.reactions).reduce<Record<string, number>>((all, e) => ({ ...all, [e]: (all[e] ?? 0) + 1 }), {});
  const below = (el: HTMLElement) => { const r = el.getBoundingClientRect(); onMenu(m, r.left, r.bottom + 4); };
  const action = 'flex size-8 items-center justify-center rounded-control text-faint hover:bg-hover hover:text-ink';

  return (
    <MessageBubble
      message={m} own={own} first={first} last={last} group={group} highlighted={highlighted} delivery={delivery}
      senderName={displayNameOf(sender)}
      avatar={<Avatar name={displayNameOf(sender)} src={sender?.avatarUrl} seed={m.senderId} size={32} />}
      bubbleProps={{
        ...longPress,
        onContextMenu: (e) => {
          // Keep the native menu for links and selected text.
          if ((e.target as HTMLElement).closest('a') || window.getSelection()?.toString()) return;
          e.preventDefault();
          onMenu(m, e.clientX, e.clientY);
        },
        style: { WebkitTouchCallout: 'none' },
      }}
      quote={m.replyTo && (
        <button type="button" onClick={() => onJump(m.replyTo!.id)} className="mb-1.5 block w-full min-w-40 rounded-[7px] border-l-[3px] border-accent bg-canvas/60 px-2.5 py-1.5 text-left text-[13px]">
          <span className="block font-semibold text-accent-text">{m.replyTo.senderId === uid ? 'You' : displayNameOf(profiles[m.replyTo.senderId])}</span>
          <span className="line-clamp-2 text-muted [overflow-wrap:anywhere]">
            {original ? (original.deletedAt ? 'Message deleted' : previewText(original.type, original.text, original.attachment?.name)) : m.replyTo.preview}
          </span>
        </button>
      )}
      media={m.attachment && <MessageMedia type={m.type} attachment={m.attachment} onOpenImage={onOpenImage} />}
      reactions={Object.keys(counts).length > 0 && (
        <div className="mt-1 flex flex-wrap gap-1">
          {Object.entries(counts).map(([emoji, count]) => (
            <button key={emoji} type="button" disabled={!canAct} aria-pressed={m.reactions[uid] === emoji}
              aria-label={`${emoji} ${count}`} title={Object.entries(m.reactions).filter(([, e]) => e === emoji).map(([id]) => (id === uid ? 'You' : displayNameOf(profiles[id]))).join(', ')}
              onClick={() => onReact(m, emoji)}
              className={cn('flex h-7 items-center gap-1 rounded-[8px] border px-1.5 text-[13px] tabular-nums', m.reactions[uid] === emoji ? 'border-accent bg-accent-soft' : 'border-line bg-surface')}>
              <span>{emoji}</span>{count > 1 && <span className="text-[12px] text-muted">{count}</span>}
            </button>
          ))}
        </div>
      )}
      actions={m.deletedAt === null && (
        // Revealed on hover or keyboard focus; touch users long-press the message.
        <div className={cn('flex shrink-0 opacity-0 transition-opacity group-hover/message:opacity-100 focus-within:opacity-100 pointer-coarse:sr-only', own && 'flex-row-reverse')}>
          {canAct && <button type="button" aria-label="Reply" className={action} onClick={() => onReply(m)}><Reply className="size-4" /></button>}
          {canAct && <button type="button" aria-label="Add reaction" className={action} onClick={(e) => below(e.currentTarget)}><SmilePlus className="size-4" /></button>}
          <button type="button" aria-label="More actions" aria-haspopup="menu" className={action} onClick={(e) => below(e.currentTarget)}><MoreHorizontal className="size-4" /></button>
        </div>
      )}
      footer={m.failed && (
        <p role="alert" className="mt-1 flex items-center gap-2 text-[12.5px] text-danger">
          Not sent.
          <button type="button" className="font-semibold underline underline-offset-2" onClick={() => void retry(m.id)}>Retry</button>
          <button type="button" className="text-faint" onClick={() => void discard(m.id)}>Discard</button>
        </p>
      )}
    />
  );
}
