import { beforeEach, describe, expect, it, vi } from 'vitest';
import { documents } from '../stubs/fake-admin-firestore';

vi.mock('firebase-admin/firestore', async () => {
  const { FieldValue } = await import('../stubs/fake-admin-firestore');
  const { Timestamp } = await import('../stubs/fake-timestamp');
  return { FieldValue, Timestamp };
});
vi.mock('@/server/firebase-admin', async () => {
  const { fakeDb } = await import('../stubs/fake-admin-firestore');
  return { adminDb: () => fakeDb };
});
vi.mock('@/server/mirror', () => ({ syncMembership: vi.fn(), drainMirrorRepairs: vi.fn() }));

import { directConversationId, LIMITS } from '@/lib/constants';
import { fakeDb } from '../stubs/fake-admin-firestore';
import { acceptRequest, cancelRequest, declineRequest, deleteRequestsBetween, deleteRequestsOf, requestNoticeId, sendRequest } from '@/server/services/requests';

const cid = directConversationId('alice', 'bob');
const pending = (from = 'alice', to = 'bob') => documents.get(`contactRequests/${from}_${to}`);
const notes = () => [...documents.entries()].filter(([key]) => key.startsWith(`conversations/${cid}/messages/`)).map(([, v]) => v);
const notice = (to = 'bob', from = 'alice') => documents.get(`users/${to}/notifications/${requestNoticeId(from)}`);
const unavailable = { status: 403, message: "You can't send a request to this person." };

beforeEach(() => {
  documents.clear();
  vi.useRealTimers();
  for (const uid of ['alice', 'bob']) {
    documents.set(`publicProfiles/${uid}`, { displayName: uid, username: uid });
    documents.set(`users/${uid}`, { preferences: {} });
  }
});

describe('asking', () => {
  it('records one request however often it is repeated', async () => {
    await sendRequest('alice', 'bob', 'hello');
    await sendRequest('alice', 'bob', 'something else');
    expect(pending()).toMatchObject({ participants: ['alice', 'bob'], note: 'hello' });
  });

  it('is refused for yourself and for a person who does not exist', async () => {
    await expect(sendRequest('alice', 'alice', '')).rejects.toMatchObject({ status: 400 });
    await expect(sendRequest('alice', 'nobody', '')).rejects.toMatchObject({ status: 404 });
  });

  it.each(['users/alice/blockedUsers/bob', 'users/bob/blockedUsers/alice'])('says the same thing whoever blocked (%s)', async (block) => {
    documents.set(block, {});
    await expect(sendRequest('alice', 'bob', '')).rejects.toMatchObject(unavailable);
    expect(pending()).toBeUndefined();
  });

  it('respects someone who takes no requests', async () => {
    documents.set('users/bob', { preferences: { allowRequests: false } });
    await expect(sendRequest('alice', 'bob', '')).rejects.toMatchObject({ status: 403 });
  });

  it('waits 30 days after a refusal', async () => {
    vi.useFakeTimers({ now: Date.parse('2026-01-01T00:00:00Z') });
    await sendRequest('alice', 'bob', '');
    await declineRequest('bob', 'alice');
    expect(pending()).toBeUndefined();
    vi.advanceTimersByTime(29 * 86_400_000);
    await expect(sendRequest('alice', 'bob', '')).rejects.toMatchObject({ status: 409, code: 'request_cooldown' });
    vi.advanceTimersByTime(2 * 86_400_000);
    await expect(sendRequest('alice', 'bob', '')).resolves.toEqual({ status: 'sent' });
  });

  it('can be asked again at once after cancelling', async () => {
    await sendRequest('alice', 'bob', '');
    await cancelRequest('alice', 'bob');
    await sendRequest('alice', 'bob', 'again');
    expect(pending()).toMatchObject({ note: 'again' });
  });

  it('limits how many can be waiting', async () => {
    for (let i = 0; i < LIMITS.outgoingRequests; i += 1) documents.set(`contactRequests/alice_p${i}`, { from: 'alice' });
    await expect(sendRequest('alice', 'bob', '')).rejects.toMatchObject({ status: 409, code: 'too_many_requests' });
  });
});

describe('accepting', () => {
  it('connects both people and delivers the note once, as the requester’s unread message', async () => {
    await sendRequest('alice', 'bob', 'hello');
    await acceptRequest('bob', 'alice');
    await acceptRequest('bob', 'alice');
    expect(documents.has('users/alice/contacts/bob')).toBe(true);
    expect(documents.has('users/bob/contacts/alice')).toBe(true);
    expect(documents.get(`conversations/${cid}`)).toMatchObject({ messageCount: 1, lastMessage: { senderId: 'alice', text: 'hello' } });
    expect(notes()).toHaveLength(1);
    expect(documents.get(`users/alice/readStates/${cid}`)).toMatchObject({ readCount: 1 });
    expect(documents.get(`users/bob/readStates/${cid}`)).toMatchObject({ readCount: 0 });
    expect(pending()).toBeUndefined();
  });

  it('adds the note to a conversation that already exists', async () => {
    documents.set(`conversations/${cid}`, { type: 'direct', memberIds: ['alice', 'bob'], messageCount: 5, locked: false });
    documents.set(`conversations/${cid}/members/alice`, { uid: 'alice' });
    documents.set(`users/alice/readStates/${cid}`, { readCount: 5 });
    await sendRequest('alice', 'bob', 'hello again');
    await acceptRequest('bob', 'alice');
    expect(documents.get(`conversations/${cid}`)).toMatchObject({ messageCount: 6 });
    expect(documents.get(`users/alice/readStates/${cid}`)).toMatchObject({ readCount: 6 });
  });

  it('treats asking back as accepting', async () => {
    await sendRequest('alice', 'bob', 'hello');
    await expect(sendRequest('bob', 'alice', '')).resolves.toEqual({ status: 'connected' });
    expect(documents.has('users/alice/contacts/bob')).toBe(true);
    expect(pending()).toBeUndefined();
  });

  it('is refused, and the request dropped, if a block arrived meanwhile', async () => {
    await sendRequest('alice', 'bob', 'hello');
    documents.set('users/bob/blockedUsers/alice', {});
    await expect(acceptRequest('bob', 'alice')).rejects.toMatchObject({ status: 404 });
    expect(pending()).toBeUndefined();
    expect(documents.has(`conversations/${cid}`)).toBe(false);
  });

  it('cannot be done by the person who asked', async () => {
    await sendRequest('alice', 'bob', '');
    await expect(acceptRequest('alice', 'bob')).rejects.toMatchObject({ status: 404 });
    expect(documents.has('users/bob/contacts/alice')).toBe(false);
  });
});

describe('deleting an account', () => {
  it('removes every request and refusal that names the person, and nothing else', async () => {
    documents.set('contactRequests/alice_bob', { participants: ['alice', 'bob'] });
    documents.set('requestCooldowns/cara_alice', { participants: ['cara', 'alice'] });
    documents.set('contactRequests/bob_cara', { participants: ['bob', 'cara'] });
    await deleteRequestsOf('alice');
    expect([...documents.keys()].filter((k) => k.startsWith('contactRequests/') || k.startsWith('requestCooldowns/')))
      .toEqual(['contactRequests/bob_cara']);
  });
});

describe('telling the person who was asked', () => {
  it('leaves one unread notification naming the sender, and nothing for the sender', async () => {
    await sendRequest('alice', 'bob', 'hello');
    expect(notice()).toMatchObject({ type: 'request_received', actorId: 'alice', read: false });
    expect([...documents.keys()].filter((k) => k.startsWith('users/alice/notifications/'))).toEqual([]);
  });

  it('does not stack a second one when the same request is repeated', async () => {
    await sendRequest('alice', 'bob', 'hello');
    documents.set(`users/bob/notifications/${requestNoticeId('alice')}`, { ...notice()!, read: true });
    await sendRequest('alice', 'bob', 'hello');
    expect(notice()).toMatchObject({ read: true });
    expect([...documents.keys()].filter((k) => k.startsWith('users/bob/notifications/'))).toHaveLength(1);
  });

  it('is sent even when the sender has already saved the other person, and saving alone sends nothing', async () => {
    documents.set('users/alice/contacts/bob', { addedAt: 1 });
    expect(notice()).toBeUndefined();
    await expect(sendRequest('alice', 'bob', '')).resolves.toEqual({ status: 'sent' });
    expect(notice()).toMatchObject({ type: 'request_received' });
    expect(documents.get('users/alice/contacts/bob')).toEqual({ addedAt: 1 });
  });

  it('is not sent for someone who takes no requests, or has blocked the sender', async () => {
    documents.set('users/bob', { preferences: { allowRequests: false } });
    await expect(sendRequest('alice', 'bob', '')).rejects.toMatchObject({ status: 403 });
    documents.set('users/bob', { preferences: {} });
    documents.set('users/bob/blockedUsers/alice', {});
    await expect(sendRequest('alice', 'bob', '')).rejects.toMatchObject(unavailable);
    expect(notice()).toBeUndefined();
  });

  it('is replaced by a fresh unread one when asking again after cancelling', async () => {
    await sendRequest('alice', 'bob', '');
    await cancelRequest('alice', 'bob');
    expect(notice()).toMatchObject({ outcome: 'cancelled', read: true });
    await sendRequest('alice', 'bob', 'again');
    expect(notice()).toMatchObject({ type: 'request_received', read: false });
    expect(notice()!.outcome).toBeUndefined();
  });
});

describe('what the recipient is shown afterwards', () => {
  it('records acceptance, marks it read, and connects both contacts', async () => {
    await sendRequest('alice', 'bob', '');
    await acceptRequest('bob', 'alice');
    expect(notice()).toMatchObject({ outcome: 'accepted', read: true });
    expect(documents.get('users/alice/contacts/bob')).toMatchObject({ connected: true });
    expect(documents.get('users/bob/contacts/alice')).toMatchObject({ connected: true });
    // The sender hears about it once, and a repeated accept adds nothing.
    await acceptRequest('bob', 'alice');
    expect([...documents.keys()].filter((k) => k.startsWith('users/alice/notifications/'))).toHaveLength(1);
  });

  it('records a refusal without telling the sender', async () => {
    await sendRequest('alice', 'bob', '');
    await declineRequest('bob', 'alice');
    expect(notice()).toMatchObject({ outcome: 'declined', read: true });
    expect([...documents.keys()].filter((k) => k.startsWith('users/alice/notifications/'))).toEqual([]);
    expect(documents.has('users/bob/contacts/alice')).toBe(false);
  });

  it('records a cancellation for the recipient', async () => {
    await sendRequest('alice', 'bob', '');
    await cancelRequest('alice', 'bob');
    expect(pending()).toBeUndefined();
    expect(notice()).toMatchObject({ outcome: 'cancelled', read: true });
  });

  it('works for requests made before notifications existed', async () => {
    documents.set('contactRequests/alice_bob', { from: 'alice', to: 'bob', participants: ['alice', 'bob'], note: '' });
    await acceptRequest('bob', 'alice');
    expect(documents.has('users/bob/contacts/alice')).toBe(true);
    expect(notice()).toBeUndefined();
    documents.set('contactRequests/alice_bob', { from: 'alice', to: 'bob', participants: ['alice', 'bob'], note: '' });
    await cancelRequest('alice', 'bob');
    expect(pending()).toBeUndefined();
  });

  it('removes the notification, without a trace, when a block ends the request', async () => {
    await sendRequest('alice', 'bob', '');
    await fakeDb.runTransaction(async (tx) => deleteRequestsBetween(tx as never, 'bob', 'alice'));
    expect(pending()).toBeUndefined();
    expect(notice()).toBeUndefined();
  });
});

describe('who may act on a request', () => {
  it('lets only the person asked accept or decline, and only the sender cancel', async () => {
    documents.set('publicProfiles/cara', { displayName: 'cara', username: 'cara' });
    documents.set('users/cara', { preferences: {} });
    await sendRequest('alice', 'bob', '');
    await expect(acceptRequest('alice', 'bob')).rejects.toMatchObject({ status: 404 });
    await expect(acceptRequest('cara', 'alice')).rejects.toMatchObject({ status: 404 });
    await declineRequest('alice', 'bob');
    await declineRequest('cara', 'alice');
    await cancelRequest('bob', 'alice');
    await cancelRequest('cara', 'bob');
    expect(pending()).toMatchObject({ from: 'alice', to: 'bob' });
    expect(notice()).toMatchObject({ read: false });
    expect(notice()!.outcome).toBeUndefined();
    expect(documents.has('requestCooldowns/alice_bob')).toBe(false);
  });

  it('cannot cancel a request after it was accepted, and leaves the conversation and contacts alone', async () => {
    await sendRequest('alice', 'bob', 'hello');
    await acceptRequest('bob', 'alice');
    await cancelRequest('alice', 'bob');
    expect(notice()).toMatchObject({ outcome: 'accepted' });
    expect(documents.has(`conversations/${cid}`)).toBe(true);
    expect(documents.has('users/alice/contacts/bob')).toBe(true);
  });

  it('keeps an existing conversation and contacts when a request is sent and cancelled', async () => {
    documents.set(`conversations/${cid}`, { type: 'direct', memberIds: ['alice', 'bob'], messageCount: 3, locked: false });
    documents.set('users/alice/contacts/bob', { addedAt: 1 });
    await sendRequest('alice', 'bob', '');
    await cancelRequest('alice', 'bob');
    expect(documents.get(`conversations/${cid}`)).toMatchObject({ messageCount: 3 });
    expect(documents.get('users/alice/contacts/bob')).toEqual({ addedAt: 1 });
  });
});
