import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/firebase/client', () => ({ firebase: () => ({}) }));

import { allConversations, extraIds } from '@/features/conversations/workspace';
import { LIMITS } from '@/lib/constants';
import { conversation } from './factories';

const state = (pinned: boolean) => ({ pinned, muted: false, archived: false, markedUnread: false });
const base = { conversations: [conversation('recent')], synced: true, openId: null };

describe('conversations outside the loaded page', () => {
  it('follows pinned ones and the one being viewed', () => {
    const states = { recent: state(true), old: state(true), other: state(false) };
    expect(extraIds({ ...base, states, openId: 'ancient' })).toEqual(['old', 'ancient']);
  });

  it('adds no listener for anything already listed, or before the list has arrived', () => {
    expect(extraIds({ ...base, states: { recent: state(true) }, openId: 'recent' })).toEqual([]);
    expect(extraIds({ ...base, synced: false, states: { old: state(true) } })).toEqual([]);
  });

  it('keeps the number of extra listeners bounded', () => {
    const states = Object.fromEntries(Array.from({ length: LIMITS.pinnedChats + 10 }, (_, i) => [`p${i}`, state(true)]));
    expect(extraIds({ ...base, states })).toHaveLength(LIMITS.pinnedChats);
    expect(extraIds({ ...base, states, openId: 'ancient' })).toHaveLength(LIMITS.pinnedChats + 1);
    expect(LIMITS.pinnedChats).toBeLessThanOrEqual(50);
  });

  it('merges without duplicates', () => {
    const extras = { recent: conversation('recent'), old: conversation('old') };
    expect(allConversations({ conversations: base.conversations, extras }).map((c) => c.id)).toEqual(['recent', 'old']);
  });
});
