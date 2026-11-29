import { describe, expect, it } from 'vitest';
import { newAlerts, type AlertCandidate } from '@/features/notifications/alerts';
import { activeTypers, TYPING_STALE_MS } from '@/features/presence/typing';
import { mirrorUpdates } from '@/server/mirror';

describe('typing indicators', () => {
  it('ignores yourself and stale entries', () => {
    const now = 100_000;
    expect(activeTypers({ me: now, bob: now - 1000, cara: now - TYPING_STALE_MS - 1 }, 'me', now)).toEqual(['bob']);
  });
});

describe('message alerts', () => {
  const candidate = (extra: Partial<AlertCandidate> = {}): AlertCandidate => ({
    conversationId: 'c', lastActivityAt: 200, muted: false,
    lastMessage: { id: 'm1', senderId: 'bob', type: 'text', text: 'hi' }, ...extra,
  });
  const context = { uid: 'alice', since: 100, viewing: null };

  it('alerts once per new message', () => {
    const seen = new Map<string, string>();
    expect(newAlerts([candidate()], seen, context)).toHaveLength(1);
    expect(newAlerts([candidate()], seen, context)).toHaveLength(0);
  });

  it.each([
    ['history from before the app opened', { lastActivityAt: 50 }],
    ['muted conversations', { muted: true }],
    ['my own messages', { lastMessage: { id: 'm', senderId: 'alice', type: 'text' as const, text: '' } }],
    ['system events', { lastMessage: { id: 'm', senderId: 'bob', type: 'system' as const, text: '' } }],
  ])('stays quiet for %s', (_label, extra) => {
    expect(newAlerts([candidate(extra)], new Map(), context)).toHaveLength(0);
  });

  it('stays quiet for the conversation on screen', () => {
    expect(newAlerts([candidate()], new Map(), { ...context, viewing: 'c' })).toHaveLength(0);
  });
});

describe('presence and typing access mirror', () => {
  it('grants access between all members', () => {
    expect(mirrorUpdates('c', [], ['a', 'b'])).toEqual({
      'members/c/a': true, 'members/c/b': true, 'access/a/b/c': true, 'access/b/a/c': true,
    });
  });

  it('revokes membership, typing and both directions when someone is removed', () => {
    const updates = mirrorUpdates('c', ['a', 'b'], ['a']);
    expect(updates).toMatchObject({
      'members/c/a': true, 'members/c/b': null, 'typing/c/b': null, 'access/a/b/c': null, 'access/b/a/c': null,
    });
  });
});
