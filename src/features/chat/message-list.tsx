'use client';

import { ArrowDown, ArrowUp, Check, CheckSquare, Copy, CornerUpRight, Flag, MoreHorizontal, Pencil, Pin, PinOff, Reply, RotateCcw, SmilePlus, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Avatar } from '@/components/ui/avatar';
import { ContextMenu, type Anchor, type MenuItem } from '@/components/ui/menu';
import { Spinner } from '@/components/ui/spinner';
import { canModerateMessage } from '@/features/groups/permissions';
import { ImageViewer, MessageMedia } from '@/features/media/message-media';
import { displayNameOf } from '@/features/profile/names';
import { useLongPress } from '@/hooks/use-long-press';
import { REACTIONS } from '@/lib/constants';
import { toast, toastError } from '@/stores/toast';
import type { Attachment, Conversation, Member, Message, PublicProfile, Receipt } from '@/types/models';
import { cn } from '@/utils/cn';
import { scrollMotion } from '@/utils/motion';
import { formatDayLabel } from '@/utils/format';
import { MessageBubble } from './message-bubble';
import { copyText } from '@/utils/clipboard';
import { buildTimeline, deliveryOf, previewText } from './model';
import { systemText } from './system-text';

const NEAR_BOTTOM_PX = 96;

export interface MessageListProps {
  uid: string;
  conversation: Conversation;
  messages: Message[];
  members: Member[];
  /** When others last read the conversation; empty for people who keep receipts off. */
  receipts: Receipt[];
  /** Show read marks. False when you do not share your own. */
  showReceipts: boolean;
  /** IDs of pinned messages, and whether you may change them. */
  pinnedIds: Set<string>;
  canPin: boolean;
  profiles: Record<string, PublicProfile | null>;
  unreadFrom: string | null;
  hasMore: boolean;
  loadingOlder: boolean;
  jumpTo: { id: string; at: number } | null;
  scrollSignal: number;
  /** Announces who is typing, shown as a small bubble at the end. */
  typing?: boolean;
  onLoadOlder: () => void;
  onBottomChange: (atBottom: boolean) => void;
  onReply: (m: Message) => void;
  onEdit: (m: Message) => void;
  onDelete: (m: Message) => void;
  onForward?: (m: Message) => void;
  onReport?: (m: Message) => void;
  onPin?: (m: Message, pinned: boolean) => void;
  /** `emoji` null removes this person's reaction. */
  onReact: (m: Message, emoji: string | null) => Promise<unknown>;
  onRetry: (id: string) => void;
  onDiscard: (id: string) => void;
  /** False in a group where only admins may post. */
  canSend?: boolean;
  /** Whether messages can be removed from your own view, which anyone may do. */
  canHide?: boolean;
  /** Present while messages are being selected. */
  selection?: { ids: ReadonlySet<string>; toggle: (m: Message) => void };
  onSelect?: (m: Message) => void;
  /** Fetches history until a referenced message is on screen. */
  onSeek?: (id: string) => void;
  /** Unread messages begin further back than what is loaded. */
  unreadEarlier?: boolean;
  onSeekUnread?: () => void;
}

/** Fills its parent; headers and the composer float over it, using the inset variables. */
export function MessageList(p: MessageListProps) {
  const uid = p.uid;
  const group = p.conversation.type === 'group';
  // Nobody else reads Saved Messages, so only problems with sending are worth showing there.
  const deliveryFor = (m: Message) => {
    const delivery = deliveryOf(m, p.receipts, p.conversation.memberIds, uid, p.showReceipts);
    return p.conversation.type === 'saved' && (delivery.state === 'sent' || delivery.state === 'read') ? undefined : delivery;
  };
  const scroller = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const atBottom = useRef(true);
  const previous = useRef<{ firstId?: string; lastId?: string; height: number }>({ height: 0 });
  const [away, setAway] = useState(false);
  const [fresh, setFresh] = useState(0);
  const [unreadAbove, setUnreadAbove] = useState(false);
  const [unreadSeen, setUnreadSeen] = useState(false);
  const canSend = p.canSend ?? true;
  const [highlight, setHighlight] = useState<string | null>(null);
  const [menu, setMenu] = useState<{ message: Message; anchor: Anchor } | null>(null);
  const [viewer, setViewer] = useState<string | null>(null);
  const timeline = useMemo(() => buildTimeline(p.messages, p.unreadFrom), [p.messages, p.unreadFrom]);
  const byId = useMemo(() => new Map(p.messages.map((m) => [m.id, m])), [p.messages]);
  const photos = useMemo(
    () => p.messages.flatMap((m) => (m.type === 'image' && !m.deletedAt && m.attachment ? [m.attachment] : [])),
    [p.messages],
  );
  const myRole = p.members.find((m) => m.uid === uid)?.role ?? 'member';
  const { onBottomChange } = p;

  const toBottom = useCallback((smooth = false) => {
    const el = scroller.current;
    el?.scrollTo({ top: el.scrollHeight, behavior: smooth ? scrollMotion() : 'auto' });
  }, []);

  const checkMarker = () => {
    const el = scroller.current!;
    const marker = el.querySelector<HTMLElement>('[data-unread-marker]');
    const above = !!marker && marker.offsetTop + marker.offsetHeight < el.scrollTop;
    // Reaching the marker once is enough; the shortcut does not come back.
    if (marker && !above && marker.offsetTop < el.scrollTop + el.clientHeight) setUnreadSeen(true);
    setUnreadAbove(above);
  };

  const onScroll = () => {
    const el = scroller.current!;
    checkMarker();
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
      const covered = parseFloat(getComputedStyle(content.current!).paddingTop) || 0;
      if (marker) el.scrollTop = marker.offsetTop - covered - 16;
      else el.scrollTop = el.scrollHeight;
      requestAnimationFrame(() => { if (scroller.current) checkMarker(); });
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

  // Images, reactions, the composer and the keyboard change heights; stay pinned if already at the end.
  useEffect(() => {
    const observer = new ResizeObserver(() => {
      if (atBottom.current) toBottom();
      if (scroller.current) previous.current.height = scroller.current.scrollHeight;
    });
    observer.observe(content.current!, { box: 'border-box' });
    observer.observe(scroller.current!);
    return () => observer.disconnect();
  }, [toBottom]);

  useEffect(() => { if (p.scrollSignal) toBottom(); }, [p.scrollSignal, toBottom]);

  const { onSeek } = p;
  const jump = useCallback((id: string) => {
    const node = document.getElementById(`m-${id}`);
    if (!node) return onSeek ? onSeek(id) : toast('That message is further back. Scroll up to load it.');
    atBottom.current = false; // a size change must not pull the view back to the end
    node.scrollIntoView({ block: 'center', behavior: scrollMotion() });
    setHighlight(id);
    setTimeout(() => setHighlight((h) => (h === id ? null : h)), 1600);
  }, [onSeek]);

  const jumper = useRef(jump);
  useEffect(() => { jumper.current = jump; });
  useEffect(() => {
    if (!p.jumpTo) return;
    const id = p.jumpTo.id;
    const frame = requestAnimationFrame(() => jumper.current(id));
    return () => cancelAnimationFrame(frame);
  }, [p.jumpTo]);

  const react = (m: Message, emoji: string) =>
    p.onReact(m, m.reactions[uid] === emoji ? null : emoji)
      .catch(() => toastError(null, "Couldn't add that reaction."));

  const copy = (text: string) =>
    copyText(text).then((ok) => (ok ? toast('Copied') : toastError(null, "Couldn't copy.")));

  const itemsFor = (m: Message): MenuItem[] => {
    if (m.failed) {
      return [
        { label: 'Retry', icon: RotateCcw, onSelect: () => p.onRetry(m.id) },
        ...(m.text ? [{ label: 'Copy text', icon: Copy, onSelect: () => void copy(m.text) }] : []),
        { label: 'Discard', icon: Trash2, danger: true, onSelect: () => p.onDiscard(m.id) },
      ];
    }
    const own = m.senderId === uid;
    const sent = !m.pending;
    const select = sent && !!p.onSelect && { label: 'Select', icon: CheckSquare, onSelect: () => p.onSelect!(m) };
    if (m.deletedAt !== null) {
      return [select, !!p.canHide && { label: 'Delete', icon: Trash2, danger: true, onSelect: () => p.onDelete(m) }]
        .filter((i): i is MenuItem => !!i);
    }
    const senderRole = p.members.find((x) => x.uid === m.senderId)?.role ?? null;
    const forward = p.onForward;
    const items: Array<MenuItem | false> = [
      sent && !p.conversation.locked && canSend && { label: 'Reply', icon: Reply, onSelect: () => p.onReply(m) },
      !!m.text && { label: 'Copy text', icon: Copy, onSelect: () => void copy(m.text) },
      sent && !!forward && { label: 'Forward', icon: CornerUpRight, onSelect: () => forward!(m) },
      sent && !!p.onPin && p.canPin && !p.conversation.locked && m.type !== 'system' && (p.pinnedIds.has(m.id)
        ? { label: 'Unpin', icon: PinOff, onSelect: () => p.onPin!(m, false) }
        : { label: 'Pin', icon: Pin, onSelect: () => p.onPin!(m, true) }),
      sent && own && !p.conversation.locked && m.type !== 'voice' && { label: 'Edit', icon: Pencil, onSelect: () => p.onEdit(m) },
      select,
      sent && !own && m.type !== 'system' && !!p.onReport && { label: 'Report', icon: Flag, onSelect: () => p.onReport!(m) },
      sent && (!!p.canHide || own || (group && canModerateMessage(myRole, senderRole))) && { label: 'Delete', icon: Trash2, danger: true, onSelect: () => p.onDelete(m) },
    ];
    return items.filter((i): i is MenuItem => !!i);
  };

  const openMenu = (message: Message, x: number, y: number) => {
    if (p.selection) return;
    if (message.deletedAt === null || p.canHide) setMenu({ message, anchor: { x, y } });
  };

  const divider = 'rounded-full bg-surface/85 px-3 py-1 text-[12px] font-medium shadow-bubble';

  return (
    <div className="relative min-h-0 flex-1">
      <div ref={scroller} onScroll={onScroll} className="scroll-area h-full [overflow-anchor:none]">
        <div ref={content} role="log" aria-label="Messages" aria-live="polite" aria-relevant="additions"
          style={{ paddingTop: 'calc(var(--top-inset, 0px) + 4px)', paddingBottom: 'calc(var(--bottom-inset, 0px) + 6px)' }}
          className="mx-auto flex min-h-full max-w-3xl flex-col justify-end px-3 md:px-5">
          {p.hasMore && <div className="flex h-12 items-center justify-center text-faint">{p.loadingOlder ? <Spinner label="Loading earlier messages" /> : <button type="button" onClick={p.onLoadOlder} className={divider}>Load earlier messages</button>}</div>}
          {timeline.map((item) => {
            if (item.kind === 'day') {
              return <p key={item.key} className={cn(divider, 'mx-auto mt-4 text-faint')}>{formatDayLabel(item.at)}</p>;
            }
            if (item.kind === 'unread') {
              return (
                <div key={item.key} data-unread-marker role="separator" className="mt-4 flex items-center gap-3 text-accent-text">
                  <span className="h-px flex-1 bg-accent/45" /><span className={divider}>New messages</span><span className="h-px flex-1 bg-accent/45" />
                </div>
              );
            }
            if (item.kind === 'system') {
              return <p key={item.key} id={`m-${item.message.id}`} className="mx-auto mt-3 max-w-[85%] rounded-[12px] bg-surface/70 px-3 py-1 text-center text-[12.5px] text-faint">{systemText(item.message, uid, p.profiles)}</p>;
            }
            const m = item.message;
            const row = (
              <Row
                key={item.key} canHide={!!p.canHide} canReply={canSend} message={m} first={item.first} last={item.last} group={group} uid={uid}
                profiles={p.profiles} original={m.replyTo ? byId.get(m.replyTo.id) : undefined}
                delivery={m.senderId === uid ? deliveryFor(m) : undefined}
                highlighted={highlight === m.id} canAct={!m.pending && !p.conversation.locked}
                onMenu={openMenu} onReact={react} onJump={jump} onReply={p.onReply} onOpenImage={(a: Attachment) => setViewer(a.mediaId)}
                onRetry={p.onRetry} onDiscard={p.onDiscard}
              />
            );
            if (!p.selection) return row;
            const selectable = !m.pending && !m.failed;
            const checked = p.selection.ids.has(m.id);
            const who = m.senderId === uid ? 'You' : displayNameOf(p.profiles[m.senderId]);
            const toggle = () => { if (selectable) p.selection!.toggle(m); };
            return (
              <div key={item.key} role="checkbox" aria-checked={checked} aria-disabled={!selectable} tabIndex={0}
                aria-label={`${who}: ${m.deletedAt ? 'Message deleted' : previewText(m.type, m.text, m.attachment?.name)}`}
                onClick={toggle} onKeyDown={(e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); toggle(); } }}
                className={cn('relative -mx-2 cursor-pointer rounded-[16px] py-px pr-2 pl-10 transition-colors', checked ? 'bg-accent-soft' : 'hover:bg-hover')}>
                <span aria-hidden="true" className={cn('absolute bottom-2.5 left-2.5 flex size-5 items-center justify-center rounded-full border-[1.5px]', checked ? 'border-accent bg-accent text-accent-ink' : 'border-line-strong bg-surface', !selectable && 'opacity-40')}>
                  {checked && <Check className="size-3" strokeWidth={3} />}
                </span>
                <div inert>{row}</div>
              </div>
            );
          })}
          {p.typing && (
            <div aria-hidden="true" className="animate-rise mt-3 flex">
              <span className={cn('flex h-9 items-center gap-1 rounded-bubble bg-other px-3.5 shadow-bubble', group && 'ml-10')}>
                {[0, 1, 2].map((i) => <span key={i} className="size-1.5 rounded-full bg-faint" style={{ animation: `typing 1.2s ${i * 0.16}s infinite` }} />)}
              </span>
            </div>
          )}
        </div>
      </div>

      {p.unreadFrom && !unreadSeen && (unreadAbove || p.unreadEarlier) && (
        <button type="button"
          onClick={() => {
            if (p.unreadEarlier && p.onSeekUnread) p.onSeekUnread();
            else scroller.current?.querySelector<HTMLElement>('[data-unread-marker]')?.scrollIntoView({ block: 'center', behavior: scrollMotion() });
            setUnreadSeen(true);
          }}
          style={{ top: 'calc(var(--top-inset, 0px) + 8px)' }}
          className="glass-strong animate-drop absolute left-1/2 z-10 flex h-9 -translate-x-1/2 items-center gap-1.5 rounded-full px-3.5 text-[13px] font-semibold whitespace-nowrap">
          <ArrowUp className="size-4 text-accent-text" />Jump to first unread
        </button>
      )}

      {away && (
        <button type="button" onClick={() => { toBottom(true); setFresh(0); }}
          style={{ bottom: 'calc(var(--bottom-inset, 0px) + 8px)' }}
          className="glass-strong animate-rise absolute right-4 z-10 flex h-10 min-w-10 items-center justify-center gap-1.5 rounded-full px-3 text-[13px] font-semibold"
          aria-label={fresh ? `${fresh} new messages, scroll to latest` : 'Scroll to latest messages'}>
          {fresh > 0 && <span className="text-accent-text">{fresh} new</span>}
          <ArrowDown className="size-4" />
        </button>
      )}

      {menu && (
        <ContextMenu
          anchor={menu.anchor} label="Message actions" items={itemsFor(menu.message)} onClose={() => setMenu(null)}
          header={!menu.message.pending && !menu.message.deletedAt && !p.conversation.locked ? (
            <div className="mb-1 flex gap-0.5 border-b border-line pb-1.5">
              {REACTIONS.map((emoji) => (
                <button key={emoji} type="button" role="menuitem" tabIndex={-1} aria-label={`React ${emoji}`}
                  onClick={() => { setMenu(null); void react(menu.message, emoji); }}
                  className={cn('flex size-9 items-center justify-center rounded-full text-[19px] transition-transform hover:scale-110 hover:bg-hover focus:bg-hover', menu.message.reactions[uid] === emoji && 'bg-accent-soft')}>
                  {emoji}
                </button>
              ))}
            </div>
          ) : undefined}
        />
      )}
      {viewer && <ImageViewer items={photos} startId={viewer} onClose={() => setViewer(null)} />}
    </div>
  );
}

function Row({ canHide, canReply, message: m, first, last, group, uid, profiles, original, delivery, highlighted, canAct, onMenu, onReact, onJump, onReply, onOpenImage, onRetry, onDiscard }: {
  canHide: boolean; canReply: boolean;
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
  onRetry: (id: string) => void;
  onDiscard: (id: string) => void;
}) {
  const own = m.senderId === uid;
  const sender = profiles[m.senderId];
  const longPress = useLongPress((x, y) => onMenu(m, x, y));
  const counts = Object.values(m.reactions).reduce<Record<string, number>>((all, e) => ({ ...all, [e]: (all[e] ?? 0) + 1 }), {});
  const below = (el: HTMLElement) => { const r = el.getBoundingClientRect(); onMenu(m, r.left, r.bottom + 4); };
  const action = 'flex size-8 items-center justify-center rounded-full text-faint hover:bg-hover hover:text-ink';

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
        <button type="button" onClick={() => onJump(m.replyTo!.id)} className="mb-1.5 block w-full min-w-40 rounded-[10px] border-l-[3px] border-accent bg-canvas px-2.5 py-1.5 text-left text-[13px]">
          <span className="block font-semibold text-accent-text">{m.replyTo.senderId === uid ? 'You' : displayNameOf(profiles[m.replyTo.senderId])}</span>
          <span className="line-clamp-2 text-muted [overflow-wrap:anywhere]">
            {original ? (original.deletedAt ? 'Message deleted' : previewText(original.type, original.text, original.attachment?.name)) : m.replyTo.preview}
          </span>
        </button>
      )}
      media={m.attachment && <MessageMedia type={m.type} attachment={m.attachment} onOpenImage={onOpenImage} />}
      reactions={Object.keys(counts).length > 0 && (
        <div className={cn('relative z-[1] -mt-1 flex flex-wrap gap-1 px-2', own && 'justify-end')}>
          {Object.entries(counts).map(([emoji, count]) => (
            <button key={emoji} type="button" disabled={!canAct} aria-pressed={m.reactions[uid] === emoji}
              aria-label={`${emoji} ${count}`} title={Object.entries(m.reactions).filter(([, e]) => e === emoji).map(([id]) => (id === uid ? 'You' : displayNameOf(profiles[id]))).join(', ')}
              onClick={() => onReact(m, emoji)}
              className={cn('flex h-7 items-center gap-1 rounded-full border bg-surface px-2 text-[13px] tabular-nums shadow-bubble', m.reactions[uid] === emoji ? 'border-accent-text' : 'border-line')}>
              <span>{emoji}</span>{count > 1 && <span className="text-[12px] text-muted">{count}</span>}
            </button>
          ))}
        </div>
      )}
      actions={(m.deletedAt === null || canHide) && (
        // Revealed on hover or keyboard focus; touch users long-press the message.
        <div className={cn('flex shrink-0 rounded-full bg-surface/90 p-0.5 opacity-0 shadow-bubble transition-opacity group-hover/message:opacity-100 focus-within:opacity-100 pointer-coarse:sr-only', own && 'flex-row-reverse')}>
          {canAct && canReply && m.deletedAt === null && <button type="button" aria-label="Reply" className={action} onClick={() => onReply(m)}><Reply className="size-4" /></button>}
          {canAct && m.deletedAt === null && <button type="button" aria-label="Add reaction" className={action} onClick={(e) => below(e.currentTarget)}><SmilePlus className="size-4" /></button>}
          <button type="button" aria-label="More actions" aria-haspopup="menu" className={action} onClick={(e) => below(e.currentTarget)}><MoreHorizontal className="size-4" /></button>
        </div>
      )}
      footer={m.failed && (
        <p role="alert" className="mt-1.5 flex items-center gap-2.5 rounded-full bg-surface/90 px-3 py-1 text-[12.5px] text-danger shadow-bubble">
          Not sent.
          <button type="button" className="font-semibold underline underline-offset-2" onClick={() => onRetry(m.id)}>Retry</button>
          <button type="button" className="text-faint" onClick={() => onDiscard(m.id)}>Discard</button>
        </p>
      )}
    />
  );
}
