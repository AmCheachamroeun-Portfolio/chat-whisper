import { beforeEach, describe, expect, it, vi } from 'vitest';
import { documents } from '../stubs/fake-admin-firestore';

vi.mock('firebase-admin/firestore', async () => {
  const { FieldValue } = await import('../stubs/fake-admin-firestore');
  return { FieldValue };
});
vi.mock('@/server/firebase-admin', async () => {
  const { fakeDb } = await import('../stubs/fake-admin-firestore');
  return { adminDb: () => fakeDb };
});

import { deleteReportsBy, fileReport } from '@/server/services/reports';

const reports = () => [...documents.entries()].filter(([key]) => key.startsWith('reports/')).map(([, v]) => v);
const about = (extra: Record<string, unknown> = {}) => ({
  targetType: 'message' as const, userId: 'bob', conversationId: 'c1', messageId: 'm1', reason: 'spam' as const, details: '', ...extra,
});
const profile = { targetType: 'user' as const, userId: 'bob', reason: 'spam' as const, details: '' };

beforeEach(() => {
  documents.clear();
  documents.set('publicProfiles/bob', { username: 'bob', displayName: 'Bob', bio: 'hi' });
  documents.set('users/bob', { email: 'bob@example.com' });
  documents.set('conversations/c1', { type: 'direct', memberIds: ['alice', 'bob'] });
  documents.set('conversations/c1/messages/m1', { senderId: 'bob', type: 'text', text: 'buy now', deletedAt: null, attachment: null, createdAt: 1 });
  documents.set('conversations/c1/messages/m2', { senderId: 'bob', type: 'text', text: 'a private aside', deletedAt: null, attachment: null });
  documents.set('conversations/c1/messages/s1', { senderId: 'bob', type: 'system', text: 'Bob joined' });
});

describe('reporting', () => {
  it('copies only the reported message, and nothing private about the person', async () => {
    await expect(fileReport('alice', about())).resolves.toEqual({ status: 'received' });
    const stored = JSON.stringify(reports());
    expect(stored).toContain('buy now');
    expect(stored).not.toContain('a private aside');
    expect(stored).not.toContain('bob@example.com');
  });

  it('keeps one report however often it is sent', async () => {
    await fileReport('alice', about());
    await expect(fileReport('alice', about({ details: 'again' }))).resolves.toEqual({ status: 'already' });
    expect(reports()).toHaveLength(1);
    expect(reports()[0]).toMatchObject({ details: '' });
  });

  it('will not read a conversation the reporter is not in, and says the same for a missing one', async () => {
    for (const input of [about(), about({ conversationId: 'missing' })]) {
      await expect(fileReport('mallory', input)).rejects.toMatchObject({ status: 403 });
    }
    expect(reports()).toHaveLength(0);
  });

  it.each([
    ['a system message', { messageId: 's1' }],
    ['a missing message', { messageId: 'gone' }],
    ['someone who did not write it', { userId: 'cara' }],
  ])('refuses %s', async (_label, change) => {
    await expect(fileReport('alice', about(change))).rejects.toMatchObject({ status: 404 });
  });

  it('refuses reporting yourself', async () => {
    await expect(fileReport('bob', profile)).rejects.toMatchObject({ status: 400 });
  });

  it('removes only what a deleted account filed', async () => {
    await fileReport('alice', profile);
    await fileReport('cara', profile);
    await deleteReportsBy('alice');
    expect(reports()).toEqual([expect.objectContaining({ reporterId: 'cara' })]);
  });
});
