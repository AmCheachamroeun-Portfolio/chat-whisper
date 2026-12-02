import { describe, expect, it } from 'vitest';
import {
  applyLiveWindow, buildTimeline, deliveryOf, filterConversations, firstUnreadId, mergeMessages,
  previewText, unreadCount, type ListEntry,
} from '@/features/chat/model';
import { conversation, message, minutes, NOON, receipt } from './factories';

describe('mergeMessages', () => {
  it('keeps one copy per client ID when the optimistic and server versions meet', () => {
    const optimistic = message('m1', { pending: true });
    const server = message('m1', { createdAt: NOON + 40 });
    expect(mergeMessages([optimistic], [server])).toEqual([server]);
  });

  it('never replaces a confirmed message with a pending one', () => {
    const server = message('m1');
    expect(mergeMessages([server], [message('m1', { pending: true })])).toEqual([server]);
  });

  it('orders by server time, then by ID', () => {
    const merged = mergeMessages([message('b'), message('c', { createdAt: NOON - 1 }), message('a')]);
    expect(merged.map((m) => m.id)).toEqual(['c', 'a', 'b']);
  });
});

describe('applyLiveWindow', () => {
  it('keeps messages that slid out of the live window', () => {
    const held = [message('1', { createdAt: 1 }), message('2', { createdAt: 2 })];
    const next = applyLiveWindow(held, [held[1]!, message('3', { createdAt: 3 })], new Set(), 2);
    expect(next.reset).toBe(false);
    expect(next.messages.map((m) => m.id)).toEqual(['1', '2', '3']);
  });

  it('resets rather than hiding a gap after a long disconnect', () => {
    const held = [message('1', { createdAt: 1 })];
    const next = applyLiveWindow(held, [message('8', { createdAt: 8 }), message('9', { createdAt: 9 })], new Set(), 2);
    expect(next.reset).toBe(true);
    expect(next.messages.map((m) => m.id)).toEqual(['8', '9']);
  });

  it('drops messages the server removed', () => {
    expect(applyLiveWindow([message('1')], [], new Set(['1'])).messages).toEqual([]);
  });
});

describe('changes that are still on their way', () => {
  it('show at once without marking a delivered message as sending', () => {
    const held = [message('1', { createdAt: 1 })];
    const edited = message('1', { createdAt: 1, text: 'edited', pending: true });
    expect(applyLiveWindow(held, [edited], new Set()).messages[0]).toMatchObject({ text: 'edited', pending: false });
  });

  it('keep a message that was never delivered marked as sending', () => {
    const held = [message('1', { pending: true })];
    expect(applyLiveWindow(held, held, new Set()).messages[0]).toMatchObject({ pending: true });
  });
});

describe('buildTimeline', () => {
  const kinds = (items: ReturnType<typeof buildTimeline>) => items.map((i) => i.kind);

  it('adds a separator for each day', () => {
    const items = buildTimeline([message('1', { createdAt: NOON - 86_400_000 }), message('2')]);
    expect(kinds(items)).toEqual(['day', 'message', 'day', 'message']);
  });

  it('groups consecutive messages from one sender within five minutes', () => {
    const items = buildTimeline([
      message('1'), message('2', { createdAt: NOON + minutes(1) }), message('3', { createdAt: NOON + minutes(9) }),
      message('4', { senderId: 'bob', createdAt: NOON + minutes(10) }),
    ]).filter((i) => i.kind === 'message');
    expect(items.map((i) => [i.first, i.last])).toEqual([[true, false], [false, true], [true, true], [true, true]]);
  });

  it('breaks a group at the unread separator', () => {
    const items = buildTimeline([message('1'), message('2', { createdAt: NOON + 1000 })], '2');
    expect(kinds(items)).toEqual(['day', 'message', 'unread', 'message']);
    expect(items.filter((i) => i.kind === 'message').map((i) => [i.first, i.last])).toEqual([[true, true], [true, true]]);
  });

  it('renders system events on their own', () => {
    expect(kinds(buildTimeline([message('1', { type: 'system' })]))).toEqual(['day', 'system']);
  });
});

describe('unread state', () => {
  it('is the difference between the message count and the read position', () => {
    const c = conversation('c', { messageCount: 7, lastMessage: { id: 'm', senderId: 'bob', type: 'text', text: 'hi' } });
    expect(unreadCount(c, 4, 'alice')).toBe(3);
    expect(unreadCount(c, 9, 'alice')).toBe(0);
  });

  it('shows nothing before the read position has loaded, or when I sent the last message', () => {
    const c = conversation('c', { messageCount: 7, lastMessage: { id: 'm', senderId: 'alice', type: 'text', text: 'hi' } });
    expect(unreadCount(c, undefined, 'alice')).toBe(0);
    expect(unreadCount(c, 1, 'alice')).toBe(0);
  });

  it('finds the first message from someone else after the read position', () => {
    const list = [
      message('1', { senderId: 'bob', createdAt: 10 }), message('2', { createdAt: 30 }),
      message('3', { senderId: 'bob', createdAt: 40 }),
    ];
    expect(firstUnreadId(list, 20, 'alice', 1)).toBe('3');
    expect(firstUnreadId(list, 20, 'alice', 0)).toBeNull();
  });
});

describe('read receipts', () => {
  const sent = message('m', { createdAt: 100 });
  const ids = ['alice', 'bob', 'cara'];
  const shared = [receipt('bob', 100), receipt('cara', 50)];

  it('reports sending and failure from local state', () => {
    expect(deliveryOf({ ...sent, pending: true }, shared, ids, 'alice').state).toBe('sending');
    expect(deliveryOf({ ...sent, pending: true, failed: true }, shared, ids, 'alice').state).toBe('failed');
  });

  it('is read only once every other member has passed the message', () => {
    expect(deliveryOf(sent, shared, ids, 'alice')).toEqual({ state: 'sent', readBy: ['bob'] });
    expect(deliveryOf(sent, shared.slice(0, 1), ['alice', 'bob'], 'alice').state).toBe('read');
  });

  it('is never "read" when nobody else is there', () => {
    expect(deliveryOf(sent, [], ['alice'], 'alice').state).toBe('sent');
  });

  it('treats someone who shares no receipt as not having read it', () => {
    expect(deliveryOf(sent, [], ['alice', 'bob'], 'alice')).toEqual({ state: 'sent', readBy: [] });
  });

  it('shows nothing as read to someone who shares no receipts themselves', () => {
    expect(deliveryOf(sent, shared.slice(0, 1), ['alice', 'bob'], 'alice', false)).toEqual({ state: 'sent', readBy: [] });
  });
});

describe('previews and filtering', () => {
  it('labels attachments without a caption', () => {
    expect(previewText('image', '', 'a.jpg')).toBe('Photo');
    expect(previewText('voice', '')).toBe('Voice message');
    expect(previewText('file', '', 'plan.pdf')).toBe('plan.pdf');
    expect(previewText('text', 'two\n lines')).toBe('two lines');
    expect(Array.from(previewText('text', '😀'.repeat(200)))).toHaveLength(140);
  });

  const entry = (id: string, extra: Partial<ListEntry['state']> = {}, more: Partial<ListEntry> = {}): ListEntry => ({
    conversation: conversation(id, { lastActivityAt: id.charCodeAt(0) }), title: id, unread: 0,
    state: { pinned: false, muted: false, archived: false, markedUnread: false, ...extra }, ...more,
  });
  const list = [entry('a', { pinned: true }), entry('b', { archived: true }), entry('c', {}, { unread: 2 }), entry('d', { markedUnread: true })];
  const ids = (...args: Parameters<typeof filterConversations>) => filterConversations(...args).map((e) => e.title);

  it('puts pinned conversations first and hides archived ones', () => {
    expect(ids(list, 'all', '')).toEqual(['a', 'd', 'c']);
    expect(ids(list, 'archived', '')).toEqual(['b']);
  });

  it('filters unread and searches by title', () => {
    expect(ids(list, 'unread', '')).toEqual(['d', 'c']);
    expect(ids(list, 'all', ' C ')).toEqual(['c']);
  });
});
