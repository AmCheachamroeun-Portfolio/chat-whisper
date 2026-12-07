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
vi.mock('@/server/mirror', () => ({ syncMembership: vi.fn(), queueMirrorRepair: vi.fn(), drainMirrorRepairs: vi.fn() }));
vi.mock('@/server/services/media', () => ({ releaseMedia: vi.fn(), avatarUrlFor: vi.fn() }));

import { syncMembership } from '@/server/mirror';
import { groupAction } from '@/server/services/groups';
import { deleteMessage, forwardMessage } from '@/server/services/messages';

const get = (path: string) => documents.get(path)!;
const quote = (id: string) => ({ id, senderId: 'alice', type: 'text', preview: 'the secret words' });
const message = (extra: Record<string, unknown> = {}) =>
  ({ senderId: 'alice', type: 'text', text: 'the secret words', deletedAt: null, attachment: null, replyTo: null, ...extra });

function seed(cid: string, readByAlice: number) {
  documents.set(`conversations/${cid}`, { type: 'group', name: 'Crew', memberIds: ['alice', 'bob'], messageCount: 5, locked: false });
  documents.set(`conversations/${cid}/members/alice`, { uid: 'alice', role: 'owner' });
  documents.set(`conversations/${cid}/members/bob`, { uid: 'bob', role: 'member' });
  documents.set(`users/alice/readStates/${cid}`, { readCount: readByAlice });
  documents.set(`users/bob/readStates/${cid}`, { readCount: 0 });
}

beforeEach(() => {
  documents.clear();
  vi.clearAllMocks();
  for (const uid of ['alice', 'bob']) documents.set(`publicProfiles/${uid}`, { displayName: uid });
  seed('c1', 5);
  documents.set('conversations/c1/messages/m1', message());
});

describe('deleting a message', () => {
  beforeEach(() => {
    documents.set('conversations/c1/messages/r1', message({ senderId: 'bob', text: 'reply', replyTo: quote('m1') }));
    documents.set('conversations/c1/messages/r2', message({ senderId: 'bob', text: 'other', replyTo: quote('m0') }));
  });

  it('removes the quoted words from every reply to it', async () => {
    await deleteMessage('alice', 'c1', 'm1');
    expect(get('conversations/c1/messages/r1')).toMatchObject({ text: 'reply', replyTo: { id: 'm1', preview: 'Message deleted' } });
    expect(get('conversations/c1/messages/r2')).toMatchObject({ replyTo: { preview: 'the secret words' } });
    expect(JSON.stringify(get('conversations/c1/messages/m1'))).not.toContain('secret');
  });

  it('finishes the clean-up when the request is repeated', async () => {
    documents.set('conversations/c1/messages/m1', message({ text: '', deletedAt: 'earlier' }));
    await deleteMessage('alice', 'c1', 'm1');
    expect(get('conversations/c1/messages/r1')).toMatchObject({ replyTo: { preview: 'Message deleted' } });
  });

  it('changes nothing for someone outside the conversation', async () => {
    await expect(deleteMessage('mallory', 'c1', 'm1')).rejects.toMatchObject({ status: 403 });
    expect(get('conversations/c1/messages/r1')).toMatchObject({ replyTo: { preview: 'the secret words' } });
  });
});

describe('unread counts after server-written messages', () => {
  const forward = () => forwardMessage('alice', {
    sourceConversationId: 'c1', messageId: 'm1', targets: [{ conversationId: 'c2', messageId: 'copy' }],
  });

  it('does not make a forwarded message unread for its sender', async () => {
    seed('c2', 5);
    await forward();
    expect(get('conversations/c2')).toMatchObject({ messageCount: 6 });
    expect(get('users/alice/readStates/c2')).toMatchObject({ readCount: 6 });
    expect(get('users/bob/readStates/c2')).toMatchObject({ readCount: 0 });
  });

  it('keeps older unread messages unread', async () => {
    seed('c2', 2);
    await forward();
    expect(get('users/alice/readStates/c2')).toMatchObject({ readCount: 2 });
  });

  it('covers notices written by the sender’s own group actions', async () => {
    await groupAction('alice', 'c1', { action: 'update', name: 'New name' });
    expect(get('users/alice/readStates/c1')).toMatchObject({ readCount: 6 });
  });

  it('still honours a position that has not moved out of the member record yet', async () => {
    seed('c2', 5);
    documents.delete('users/alice/readStates/c2');
    documents.set('conversations/c2/members/alice', { uid: 'alice', role: 'owner', readCount: 5 });
    await forward();
    expect(get('users/alice/readStates/c2')).toMatchObject({ readCount: 6 });
  });

  it('updates membership access only when membership changes', async () => {
    await groupAction('alice', 'c1', { action: 'update', name: 'New name' });
    expect(syncMembership).not.toHaveBeenCalled();
    await groupAction('alice', 'c1', { action: 'removeMember', memberId: 'bob' });
    expect(syncMembership).toHaveBeenCalledWith('c1', ['alice', 'bob'], ['alice']);
  });
});
