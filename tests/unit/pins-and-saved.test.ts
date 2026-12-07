import { beforeEach, describe, expect, it, vi } from 'vitest';
import { documents } from '../stubs/fake-admin-firestore';

vi.mock('firebase-admin/firestore', async () => {
  const { FieldValue } = await import('../stubs/fake-admin-firestore');
  return { FieldValue, Timestamp: { fromMillis: (ms: number) => ms, now: () => 1 } };
});
vi.mock('@/server/firebase-admin', async () => {
  const { fakeDb } = await import('../stubs/fake-admin-firestore');
  return { adminDb: () => fakeDb };
});
vi.mock('@/server/mirror', () => ({ syncMembership: vi.fn(), queueMirrorRepair: vi.fn(), drainMirrorRepairs: vi.fn(), sameMembers: vi.fn() }));
vi.mock('@/server/services/media', () => ({ releaseMedia: vi.fn(), avatarUrlFor: vi.fn() }));

import { syncMembership } from '@/server/mirror';
import { openSavedConversation } from '@/server/services/conversations';
import { deleteMessage, setPinned } from '@/server/services/messages';

const get = (path: string) => documents.get(path)!;
const pinsOf = (cid: string) => (get(`conversations/${cid}`).pins as Array<{ messageId: string }>).map((p) => p.messageId);

function conversation(cid: string, type: 'group' | 'direct', extra: Record<string, unknown> = {}) {
  documents.set(`conversations/${cid}`, {
    type, memberIds: ['alice', 'bob', 'cara'], locked: false, pins: [], messageCount: 3, lastMessage: null, ...extra,
  });
  documents.set(`conversations/${cid}/members/alice`, { uid: 'alice', role: type === 'group' ? 'owner' : 'member' });
  documents.set(`conversations/${cid}/members/bob`, { uid: 'bob', role: type === 'group' ? 'admin' : 'member' });
  documents.set(`conversations/${cid}/members/cara`, { uid: 'cara', role: 'member' });
  for (const id of ['m1', 'm2', 'm3', 'm4', 'm5', 'm6', 'm7']) {
    documents.set(`conversations/${cid}/messages/${id}`, { senderId: 'cara', type: 'text', text: id, deletedAt: null, attachment: null, replyTo: null });
  }
  documents.set(`conversations/${cid}/messages/sys`, { senderId: 'alice', type: 'system', text: 'x', deletedAt: null });
}

beforeEach(() => {
  documents.clear();
  vi.clearAllMocks();
  for (const uid of ['alice', 'bob', 'cara']) documents.set(`publicProfiles/${uid}`, { displayName: uid });
});

describe('pinning a message', () => {
  it('lets any member pin in a direct chat, newest first', async () => {
    conversation('d1', 'direct');
    await setPinned('cara', 'd1', 'm1', true);
    await setPinned('alice', 'd1', 'm2', true);
    expect(pinsOf('d1')).toEqual(['m2', 'm1']);
    expect(get('conversations/d1').pins).toMatchObject([{ pinnedBy: 'alice' }, { pinnedBy: 'cara' }]);
  });

  it('keeps group pins to owners and admins', async () => {
    conversation('g1', 'group');
    await expect(setPinned('cara', 'g1', 'm1', true)).rejects.toMatchObject({ status: 403 });
    await setPinned('bob', 'g1', 'm1', true);
    await setPinned('alice', 'g1', 'm2', true);
    expect(pinsOf('g1')).toEqual(['m2', 'm1']);
    await expect(setPinned('cara', 'g1', 'm1', false)).rejects.toMatchObject({ status: 403 });
    expect(pinsOf('g1')).toEqual(['m2', 'm1']);
  });

  it('refuses people outside the conversation, and locked conversations', async () => {
    conversation('d1', 'direct');
    await expect(setPinned('mallory', 'd1', 'm1', true)).rejects.toMatchObject({ status: 403 });
    documents.set('conversations/d1', { ...get('conversations/d1'), locked: true });
    await expect(setPinned('alice', 'd1', 'm1', true)).rejects.toMatchObject({ status: 403 });
    expect(pinsOf('d1')).toEqual([]);
  });

  it('is idempotent, and unpinning something not pinned changes nothing', async () => {
    conversation('d1', 'direct');
    await setPinned('alice', 'd1', 'm1', true);
    await setPinned('alice', 'd1', 'm1', true);
    await setPinned('alice', 'd1', 'm2', false);
    expect(pinsOf('d1')).toEqual(['m1']);
    await setPinned('alice', 'd1', 'm1', false);
    expect(pinsOf('d1')).toEqual([]);
  });

  it('stops at five and says why', async () => {
    conversation('d1', 'direct');
    for (const id of ['m1', 'm2', 'm3', 'm4', 'm5']) await setPinned('alice', 'd1', id, true);
    await expect(setPinned('alice', 'd1', 'm6', true)).rejects.toMatchObject({ status: 409, code: 'too_many_pins' });
    expect(pinsOf('d1')).toHaveLength(5);
  });

  it('cannot pin system notices, deleted or missing messages', async () => {
    conversation('d1', 'direct');
    documents.set('conversations/d1/messages/gone', { senderId: 'cara', type: 'text', text: '', deletedAt: 'earlier' });
    for (const id of ['sys', 'gone', 'nope']) {
      await expect(setPinned('alice', 'd1', id, true)).rejects.toMatchObject({ status: 404 });
    }
    expect(pinsOf('d1')).toEqual([]);
  });

  it('removes the pin when the message is deleted', async () => {
    conversation('d1', 'direct');
    await setPinned('alice', 'd1', 'm1', true);
    await setPinned('alice', 'd1', 'm2', true);
    await deleteMessage('cara', 'd1', 'm1');
    expect(pinsOf('d1')).toEqual(['m2']);
  });

  it('stores only the message ID, never its words', async () => {
    conversation('d1', 'direct');
    await setPinned('alice', 'd1', 'm1', true);
    expect(JSON.stringify(get('conversations/d1').pins)).not.toContain('"text"');
  });
});

describe('Saved Messages', () => {
  it('creates one private conversation per person, only they are in', async () => {
    await openSavedConversation('alice');
    expect(get('conversations/s_alice')).toMatchObject({ type: 'saved', memberIds: ['alice'], participants: [], name: 'Saved Messages', locked: false });
    expect(get('conversations/s_alice/members/alice')).toBeTruthy();
    expect(get('users/alice/readStates/s_alice')).toMatchObject({ readCount: 0 });
  });

  it('is the same conversation every time and only mirrors access once', async () => {
    const first = await openSavedConversation('alice');
    const again = await openSavedConversation('alice');
    expect(again).toEqual(first);
    expect(syncMembership).toHaveBeenCalledTimes(1);
  });

  it('gives each person their own, and nobody can be added to someone else’s', async () => {
    await openSavedConversation('alice');
    await openSavedConversation('bob');
    expect(get('conversations/s_bob').memberIds).toEqual(['bob']);
    expect(get('conversations/s_alice').memberIds).toEqual(['alice']);
  });

  it('needs a profile first', async () => {
    await expect(openSavedConversation('stranger')).rejects.toMatchObject({ status: 404 });
  });
});
