import { beforeEach, describe, expect, it, vi } from 'vitest';
import { documents } from '../stubs/fake-admin-firestore';
import { stamp } from '../stubs/fake-timestamp';

type Outgoing = { fid: string; data: Record<string, string> };
type Outcome = { error?: { code: string } };

const fcm = vi.hoisted(() => ({ sent: [] as unknown[], outcomes: [] as Array<{ error?: { code: string } }>, down: false }));

vi.mock('firebase-admin/firestore', async () => {
  const { FieldValue } = await import('../stubs/fake-admin-firestore');
  const { Timestamp } = await import('../stubs/fake-timestamp');
  return { FieldValue, Timestamp };
});
vi.mock('firebase-admin/messaging', () => ({
  getMessaging: () => ({
    sendEach: async (messages: unknown[]) => {
      if (fcm.down) throw new Error('unavailable');
      fcm.sent.push(...messages);
      const responses: Outcome[] = messages.map((_, i) => fcm.outcomes[i] ?? {});
      return { responses, successCount: responses.filter((r) => !r.error).length };
    },
  }),
}));
vi.mock('@/server/firebase-admin', async () => {
  const { fakeDb } = await import('../stubs/fake-admin-firestore');
  return { adminApp: () => ({}), adminDb: () => fakeDb };
});

import { LIMITS } from '@/lib/constants';
import { notifyMessage, registerDevice, removeAllDevices, removeDevice } from '@/server/services/push';

const sent = () => fcm.sent as Outgoing[];
const devices = (uid: string) => Object.values((documents.get(`pushDevices/${uid}`)?.devices ?? {}) as Record<string, { fid: string }>).map((d) => d.fid);
const write = (extra: Record<string, unknown> = {}) => documents.set('conversations/c1/messages/m1', {
  senderId: 'alice', type: 'text', text: 'dinner at 7', deletedAt: null, attachment: null, createdAt: stamp(Date.now()), ...extra,
});
const announce = () => notifyMessage('alice', 'c1', 'm1');

beforeEach(async () => {
  documents.clear();
  Object.assign(fcm, { sent: [], outcomes: [], down: false });
  documents.set('publicProfiles/alice', { displayName: 'Alice' });
  documents.set('users/bob', { preferences: {} });
  documents.set('users/cara', { preferences: {} });
  documents.set('conversations/c1', { type: 'group', name: 'Crew', memberIds: ['alice', 'bob', 'cara'] });
  write();
  await registerDevice('bob', 'bob-phone');
});

describe('who is notified', () => {
  it('tells other members, never the sender', async () => {
    await registerDevice('alice', 'alice-phone');
    await registerDevice('cara', 'cara-phone');
    await expect(announce()).resolves.toEqual({ sent: 2 });
    expect(sent().map((m) => m.fid).sort()).toEqual(['bob-phone', 'cara-phone']);
    expect(sent()[0]!.data).toMatchObject({ title: 'Crew', body: 'Alice: dinner at 7', conversationId: 'c1' });
  });

  it.each([
    ['muted the chat', 'users/bob/conversationStates/c1', { muted: true }],
    ['muted it for a while', 'users/bob/conversationStates/c1', { mutedUntil: Date.now() + 60_000 }],
    ['blocked the sender', 'users/bob/blockedUsers/alice', {}],
  ])('skips someone who %s', async (_label, path, data) => {
    documents.set(path, data);
    await expect(announce()).resolves.toEqual({ sent: 0 });
  });

  it('notifies again once a timed mute has passed', async () => {
    documents.set('users/bob/conversationStates/c1', { mutedUntil: Date.now() - 1 });
    await expect(announce()).resolves.toEqual({ sent: 1 });
  });

  it('skips someone who is no longer a member', async () => {
    documents.get('conversations/c1')!.memberIds = ['alice', 'cara'];
    await expect(announce()).resolves.toEqual({ sent: 0 });
  });

  it.each([
    ['everywhere', 'users/bob', { preferences: { messagePreviews: false } }],
    ['for this chat', 'users/bob/conversationStates/c1', { hidePreview: true }],
  ])('hides names and words when previews are off %s', async (_label, path, data) => {
    documents.set(path, data);
    await announce();
    expect(sent()[0]!.data).toMatchObject({ title: 'ChatWhisper', body: 'You have a new message' });
    expect(JSON.stringify(sent()[0])).not.toMatch(/dinner|Alice|Crew/);
  });
});

describe('when a notification is sent', () => {
  it('announces a message once', async () => {
    await announce();
    await expect(announce()).resolves.toEqual({ sent: 0 });
    expect(sent()).toHaveLength(1);
  });

  it.each([
    ['deleted', { deletedAt: stamp(1) }],
    ['someone else’s', { senderId: 'bob' }],
    ['a system line', { type: 'system' }],
    ['old', { createdAt: stamp(Date.now() - 6 * 60_000) }],
  ])('says nothing about a message that is %s', async (_label, change) => {
    write(change);
    await expect(announce()).resolves.toEqual({ sent: 0 });
    expect(sent()).toHaveLength(0);
  });

  it('refuses someone outside the conversation', async () => {
    await expect(notifyMessage('mallory', 'c1', 'm1')).rejects.toMatchObject({ status: 403 });
  });

  it('can be retried when the service was unreachable', async () => {
    fcm.down = true;
    await expect(announce()).rejects.toThrow('unavailable');
    fcm.down = false;
    await expect(announce()).resolves.toEqual({ sent: 1 });
  });

  it('asks for a retry only when nothing at all arrived', async () => {
    fcm.outcomes = [{ error: { code: 'messaging/internal-error' } }];
    await expect(announce()).rejects.toMatchObject({ status: 503 });
    await registerDevice('cara', 'cara-phone');
    await expect(announce()).resolves.toEqual({ sent: 1 });
    await expect(announce()).resolves.toEqual({ sent: 0 });
  });

  it('forgets a browser that has unsubscribed', async () => {
    fcm.outcomes = [{ error: { code: 'messaging/registration-token-not-registered' } }];
    await announce();
    expect(devices('bob')).toEqual([]);
    expect([...documents.keys()].filter((k) => k.startsWith('pushTokens/'))).toEqual([]);
  });
});

describe('registered browsers', () => {
  it('move to whoever signed in on them last', async () => {
    await registerDevice('cara', 'bob-phone');
    expect(devices('bob')).toEqual([]);
    expect(devices('cara')).toEqual(['bob-phone']);
  });

  it('are limited per account, dropping the oldest', async () => {
    vi.useFakeTimers({ now: Date.now() + 1000 });
    for (let i = 0; i < LIMITS.pushDevices; i += 1) {
      vi.advanceTimersByTime(1000);
      await registerDevice('bob', `extra-${i}`);
    }
    vi.useRealTimers();
    expect(devices('bob')).toHaveLength(LIMITS.pushDevices);
    expect(devices('bob')).not.toContain('bob-phone');
  });

  it('can be removed one at a time or all together', async () => {
    await registerDevice('bob', 'bob-laptop');
    await removeDevice('bob', 'bob-phone');
    expect(devices('bob')).toEqual(['bob-laptop']);
    await removeAllDevices('bob');
    expect([...documents.keys()].filter((k) => k.startsWith('push'))).toEqual([]);
  });
});
