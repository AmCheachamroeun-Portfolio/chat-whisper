import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type Next = (snapshot: unknown) => void;
type Fail = (error: unknown) => void;
const fs = vi.hoisted(() => ({ listeners: [] as { next: Next; fail: Fail }[] }));

vi.mock('firebase/firestore', () => ({
  collection: vi.fn(() => ({})), doc: vi.fn(() => ({})), query: vi.fn(() => ({})), where: vi.fn(), orderBy: vi.fn(), limit: vi.fn(),
  writeBatch: vi.fn(), deleteDoc: vi.fn(), setDoc: vi.fn(), serverTimestamp: vi.fn(),
  onSnapshot: vi.fn((_q: unknown, next: Next, fail: Fail) => { fs.listeners.push({ next, fail }); return () => {}; }),
}));
vi.mock('@/lib/firebase/client', () => ({ auth: () => ({ currentUser: { uid: 'me' } }), firebase: () => ({ db: {} }) }));
vi.mock('@/features/auth/session', () => ({ useSession: { getState: () => ({}) }, useUid: () => 'me' }));
vi.mock('@/features/chat/drafts', () => ({ loadDraft: vi.fn(), saveDraft: vi.fn() }));
vi.mock('@/services/api', () => ({ api: vi.fn(), ClientError: class extends Error {} }));
vi.mock('@/stores/toast', () => ({ toast: vi.fn(), toastError: vi.fn() }));

import { listenToNotifications, useNotifications } from '@/features/notifications/hooks';
import { listenToRequests, useRequests } from '@/features/requests/store';
import { resetListenerFailures, useSetupProblems } from '@/lib/firebase/listener-errors';

beforeEach(() => {
  fs.listeners.length = 0;
  resetListenerFailures();
  useRequests.setState({ incoming: [], outgoing: [], loaded: false, failed: false });
  useNotifications.setState({ items: [], loaded: false, failed: false });
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

const refused = { code: 'permission-denied' };
const snapshot = (docs: Record<string, unknown>[]) => ({ docs: docs.map((data, i) => ({ id: `d${i}`, data: () => data })) });

describe('contact requests the database refuses to list', () => {
  it('say so, instead of showing an empty list as if nobody had asked', () => {
    listenToRequests('me');
    fs.listeners[0]!.fail(refused);
    expect(useRequests.getState()).toMatchObject({ loaded: true, failed: true, incoming: [], outgoing: [] });
    expect(useSetupProblems.getState().failures).toEqual({ 'contact requests': 'rules' });
  });

  it('recover once the list can be read', () => {
    listenToRequests('me');
    fs.listeners[0]!.fail(refused);
    fs.listeners[0]!.next(snapshot([{ from: 'you', to: 'me', note: 'hi', createdAt: { toMillis: () => 5 } }]));
    expect(useRequests.getState().failed).toBe(false);
    expect(useRequests.getState().incoming).toHaveLength(1);
    expect(useSetupProblems.getState().failures).toEqual({});
  });
});

describe('notifications the database refuses to list', () => {
  it('say so, instead of showing "Nothing new"', () => {
    listenToNotifications('me');
    fs.listeners[0]!.fail(refused);
    expect(useNotifications.getState()).toMatchObject({ loaded: true, failed: true, items: [] });
    expect(useSetupProblems.getState().failures).toEqual({ notifications: 'rules' });
  });

  it('carry how a request ended, so the recipient can still read it', () => {
    listenToNotifications('me');
    fs.listeners[0]!.next(snapshot([
      { type: 'request_received', conversationId: '', conversationName: '', actorId: 'a', read: true, outcome: 'cancelled', createdAt: { toMillis: () => 9 } },
      { type: 'request_received', conversationId: '', conversationName: '', actorId: 'b', read: false, createdAt: { toMillis: () => 8 } },
    ]));
    const [ended, waiting] = useNotifications.getState().items;
    expect(ended).toMatchObject({ type: 'request_received', outcome: 'cancelled', read: true });
    expect(waiting!.outcome).toBeUndefined();
  });

  it('are shown normally when they load', () => {
    listenToNotifications('me');
    fs.listeners[0]!.next(snapshot([{ type: 'request_accepted', conversationId: 'c', conversationName: '', actorId: 'a', read: false, createdAt: { toMillis: () => 9 } }]));
    expect(useNotifications.getState()).toMatchObject({ loaded: true, failed: false });
    expect(useNotifications.getState().items).toHaveLength(1);
  });
});
