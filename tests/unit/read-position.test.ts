import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Regression tests for the endless spinner in a new conversation: the chat waited for the
 * person's read position, the query for it was refused, and the refusal was swallowed, so
 * the list (and a message that failed to send) never appeared.
 */
const firestore = vi.hoisted(() => ({ onSnapshot: vi.fn() }));

vi.mock('@/lib/firebase/client', () => ({ firebase: () => ({ db: {} }) }));
vi.mock('firebase/firestore', () => ({
  collection: vi.fn(), limit: (n: number) => n, orderBy: vi.fn(), query: (...parts: unknown[]) => parts, where: vi.fn(),
  onSnapshot: firestore.onSnapshot,
}));
vi.mock('@/features/chat/repository', () => ({
  conversationDoc: vi.fn(), conversationsCol: vi.fn(), migrateReadState: vi.fn(),
  readStatesCol: () => 'readStates', toConversation: vi.fn(),
}));

import { readPositionSettled } from '@/features/chat/model';
import { listenToReadStates, useWorkspace } from '@/features/conversations/workspace';

describe('when the chat may stop waiting for the read position', () => {
  it('waits while the position has not arrived and nothing has said it cannot', () => {
    expect(readPositionSettled({ known: false, failed: false, synced: false })).toBe(false);
  });

  it('goes ahead once the position is known', () => {
    expect(readPositionSettled({ known: true, failed: false, synced: false })).toBe(true);
  });

  it('goes ahead when the query failed, so the list is not hidden behind a spinner forever', () => {
    expect(readPositionSettled({ known: false, failed: true, synced: false })).toBe(true);
  });

  it('goes ahead when the server answered and there is no record for this conversation', () => {
    expect(readPositionSettled({ known: false, failed: false, synced: true })).toBe(true);
  });
});

describe('listening to read positions', () => {
  let errors: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    firestore.onSnapshot.mockReset();
    useWorkspace.setState({ reads: {}, readsSynced: false, readsFailed: false });
    errors = vi.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => errors.mockRestore());

  const snapshot = (docs: Array<{ id: string; readCount: number }>, fromCache: boolean) => ({
    docs: docs.map((d) => ({ id: d.id, data: () => ({ readCount: d.readCount, lastReadAt: { toMillis: () => 5 } }) })),
    metadata: { fromCache },
  });

  it('records a refusal and says why, instead of swallowing it', () => {
    firestore.onSnapshot.mockImplementation((_query, _next, fail) => { fail({ code: 'permission-denied' }); return () => {}; });
    listenToReadStates('alice');
    expect(useWorkspace.getState().readsFailed).toBe(true);
    expect(useWorkspace.getState().readsSynced).toBe(false);
    expect(errors).toHaveBeenCalledWith(expect.stringContaining('permission-denied'));
  });

  it('stores positions and counts only a server answer as synced', () => {
    let next: (s: unknown) => void = () => {};
    firestore.onSnapshot.mockImplementation((_query, onNext) => { next = onNext; return () => {}; });
    listenToReadStates('alice');
    next(snapshot([{ id: 'c1', readCount: 2 }], true));
    expect(useWorkspace.getState().reads).toEqual({ c1: { readCount: 2, lastReadAt: 5 } });
    expect(useWorkspace.getState().readsSynced).toBe(false);
    next(snapshot([{ id: 'c1', readCount: 3 }], false));
    expect(useWorkspace.getState().reads.c1!.readCount).toBe(3);
    expect(useWorkspace.getState().readsSynced).toBe(true);
    expect(useWorkspace.getState().readsFailed).toBe(false);
  });

  it('clears an earlier failure once positions load', () => {
    let next: (s: unknown) => void = () => {};
    firestore.onSnapshot.mockImplementation((_query, onNext) => { next = onNext; return () => {}; });
    useWorkspace.setState({ readsFailed: true });
    listenToReadStates('alice');
    next(snapshot([], false));
    expect(useWorkspace.getState().readsFailed).toBe(false);
  });
});
