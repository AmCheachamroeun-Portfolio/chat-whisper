/** Pure message-list logic: merging, deduplication, grouping, unread and receipt state. */
import { LIMITS } from '@/lib/constants';
import type { Conversation, ConversationState, Message, MessageType, Receipt } from '@/types/models';
import { isSameDay } from '@/utils/format';
import { clipStart, truncate } from '@/utils/text';

export const compareMessages = (a: Message, b: Message): number =>
  a.createdAt - b.createdAt || a.id.localeCompare(b.id);

/**
 * Merges message sources by their stable client-generated ID. Later sources win,
 * so pass them from least to most authoritative: older pages, outbox, live.
 * An outbox entry that failed keeps its failed flag until the server confirms.
 */
export function mergeMessages(...sources: Message[][]): Message[] {
  const byId = new Map<string, Message>();
  for (const source of sources) {
    for (const message of source) {
      const previous = byId.get(message.id);
      if (previous && !previous.pending && message.pending) continue;
      byId.set(message.id, message);
    }
  }
  return [...byId.values()].sort(compareMessages);
}

/**
 * Lets a newer snapshot of a message replace the held copy. An edit or reaction that
 * is still on its way to the server shows at once, without turning a delivered
 * message back into a "sending" one.
 */
export function applyUpdates(held: Message[], incoming: Message[]): Message[] {
  const delivered = new Set(held.filter((m) => !m.pending).map((m) => m.id));
  return mergeMessages(held, incoming.map((m) => (m.pending && delivered.has(m.id) ? { ...m, pending: false } : m)));
}

/** Changes to messages already on screen. Anything else would leave a gap in the history. */
export function onlyHeld(held: Message[], incoming: Message[]): Message[] {
  const ids = new Set(held.map((m) => m.id));
  return incoming.filter((m) => ids.has(m.id));
}

/**
 * Applies a new live window (the latest N messages) to what is already held.
 * Messages that slid out of the window are kept. If a full window shares nothing
 * with what we hold (a long disconnect), history is reset so no gap is hidden.
 */
export function applyLiveWindow(
  held: Message[],
  incoming: Message[],
  removedIds: Set<string>,
  pageSize: number = LIMITS.messagePage,
): { messages: Message[]; reset: boolean } {
  const kept = held.filter((m) => !removedIds.has(m.id));
  const heldIds = new Set(kept.map((m) => m.id));
  const gap =
    kept.length > 0 &&
    incoming.length >= pageSize &&
    !incoming.some((m) => heldIds.has(m.id));
  return { messages: applyUpdates(gap ? [] : kept, incoming), reset: gap };
}

export type TimelineItem =
  | { kind: 'day'; key: string; at: number }
  | { kind: 'unread'; key: string }
  | { kind: 'system'; key: string; message: Message }
  | { kind: 'message'; key: string; message: Message; first: boolean; last: boolean };

const GROUP_WINDOW_MS = 5 * 60_000;

const joins = (a: Message | undefined, b: Message | undefined): boolean =>
  !!a && !!b && a.type !== 'system' && b.type !== 'system' && a.senderId === b.senderId &&
  Math.abs(b.createdAt - a.createdAt) < GROUP_WINDOW_MS && isSameDay(a.createdAt, b.createdAt);

/** Builds the rendered timeline. `unreadFromId` marks where new messages began on open. */
export function buildTimeline(messages: Message[], unreadFromId: string | null = null): TimelineItem[] {
  const items: TimelineItem[] = [];
  messages.forEach((message, i) => {
    const previous = messages[i - 1];
    const next = messages[i + 1];
    if (!previous || !isSameDay(previous.createdAt, message.createdAt)) {
      items.push({ kind: 'day', key: `day-${message.id}`, at: message.createdAt });
    }
    if (message.id === unreadFromId) items.push({ kind: 'unread', key: 'unread' });
    if (message.type === 'system') {
      items.push({ kind: 'system', key: message.id, message });
      return;
    }
    items.push({
      kind: 'message',
      key: message.id,
      message,
      first: message.id === unreadFromId || !joins(previous, message),
      last: next?.id === unreadFromId || !joins(message, next),
    });
  });
  return items;
}

/** First message from someone else that arrived after the reader's position. */
export function firstUnreadId(messages: Message[], lastReadAt: number, uid: string, unread: number): string | null {
  if (unread <= 0) return null;
  return messages.find((m) => m.senderId !== uid && m.createdAt > lastReadAt)?.id ?? null;
}

/**
 * Whether a conversation can be drawn yet. The list waits for this person's read position so it
 * can open at the first unread message, but it must not wait for one that cannot arrive: when the
 * position query failed, or the server answered and there is no record, the list opens without
 * an anchor. Waiting forever would also hide messages that failed to send.
 */
export function readPositionSettled(status: { known: boolean; failed: boolean; synced: boolean }): boolean {
  return status.known || status.failed || status.synced;
}

export function unreadCount(
  conversation: Pick<Conversation, 'messageCount' | 'lastMessage'>,
  readCount: number | undefined,
  uid: string,
): number {
  // Until the read position has loaded, show nothing rather than a wrong number.
  if (readCount === undefined) return 0;
  if (conversation.lastMessage?.senderId === uid) return 0;
  return Math.max(0, conversation.messageCount - readCount);
}

export type DeliveryState = 'sending' | 'failed' | 'sent' | 'read';

export interface Delivery {
  state: DeliveryState;
  readBy: string[];
}

/**
 * Read means every other current member has shared a read time that has passed the
 * message. People who keep read receipts off never share one, so their reading is
 * invisible here. If you share nothing yourself you see nothing either, as in most chat apps.
 */
export function deliveryOf(
  message: Message,
  receipts: Receipt[],
  memberIds: string[],
  uid: string,
  showReceipts = true,
): Delivery {
  if (message.failed) return { state: 'failed', readBy: [] };
  if (message.pending) return { state: 'sending', readBy: [] };
  if (!showReceipts) return { state: 'sent', readBy: [] };
  const others = memberIds.filter((id) => id !== uid);
  const readBy = others.filter((id) => (receipts.find((r) => r.uid === id)?.lastReadAt ?? -1) >= message.createdAt);
  return { state: others.length > 0 && readBy.length === others.length ? 'read' : 'sent', readBy };
}

const TYPE_LABEL: Record<Exclude<MessageType, 'text' | 'system'>, string> = {
  image: 'Photo',
  video: 'Video',
  file: 'File',
  voice: 'Voice message',
};

/**
 * The copy of a message kept in a conversation summary or a reply quote. It is the
 * unaltered start of the message (or of the file's name), because firestore.rules
 * compares it with the real message: change both together.
 */
export function storedPreview(type: MessageType, text: string, attachmentName?: string): string {
  if (text || type === 'text' || type === 'system') return clipStart(text, LIMITS.previewLength);
  return type === 'file' && attachmentName ? clipStart(attachmentName, LIMITS.previewLength) : TYPE_LABEL[type];
}

/** One line of a message for display. Never store this: use storedPreview. */
export function previewText(type: MessageType, text: string, attachmentName?: string): string {
  if (type === 'text' || type === 'system') return truncate(text.replace(/\s+/g, ' ').trim(), LIMITS.previewLength);
  if (text.trim()) return truncate(text.replace(/\s+/g, ' ').trim(), LIMITS.previewLength);
  return type === 'file' && attachmentName ? truncate(attachmentName, LIMITS.previewLength) : TYPE_LABEL[type];
}

/** Leaves out what this person deleted for themselves or cleared. Nobody else is affected. */
export function isShownTo(
  message: Pick<Message, 'id' | 'createdAt' | 'pending'>,
  state: Pick<ConversationState, 'hidden' | 'clearedAt'>,
): boolean {
  if (state.hidden?.includes(message.id)) return false;
  return message.pending || message.createdAt > (state.clearedAt ?? 0);
}

export type ConversationFilter = 'all' | 'unread' | 'groups' | 'archived';
export type ConversationSort = 'recent' | 'unread' | 'name';

export interface ListEntry {
  conversation: Conversation;
  title: string;
  state: ConversationState;
  unread: number;
}

/** Pinned conversations stay on top whichever order is chosen. */
export function filterConversations<E extends ListEntry>(
  entries: E[], filter: ConversationFilter, query: string, sort: ConversationSort = 'recent',
): E[] {
  const waiting = (e: ListEntry) => Number(e.unread > 0 || e.state.markedUnread);
  const needle = query.trim().toLowerCase();
  return entries
    .filter((e) => (filter === 'archived' ? e.state.archived : !e.state.archived))
    .filter((e) => filter !== 'unread' || e.unread > 0 || e.state.markedUnread)
    .filter((e) => filter !== 'groups' || e.conversation.type === 'group')
    .filter((e) => !needle || e.title.toLowerCase().includes(needle))
    .sort(
      (a, b) =>
        Number(b.state.pinned) - Number(a.state.pinned) ||
        (sort === 'unread' ? waiting(b) - waiting(a) : sort === 'name' ? a.title.localeCompare(b.title) : 0) ||
        b.conversation.lastActivityAt - a.conversation.lastActivityAt,
    );
}

/** Lowercases and drops Latin accents so "cafe" finds "Café". Other scripts, such as Khmer, are left untouched. */
export function foldForSearch(text: string): string {
  return text.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

/** Every word of the search must appear somewhere in the message, in any order. */
export function matchesSearch(haystack: string, query: string): boolean {
  const words = foldForSearch(query).split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const text = foldForSearch(haystack);
  return words.every((w) => text.includes(w));
}
