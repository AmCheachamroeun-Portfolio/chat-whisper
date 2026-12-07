import { beforeEach, describe, expect, it, vi } from 'vitest';

const repository = vi.hoisted(() => ({ commitMessage: vi.fn(), messageExists: vi.fn(), currentQuote: vi.fn() }));
vi.mock('@/features/chat/repository', () => repository);
vi.mock('@/features/notifications/push', () => ({ announceMessage: vi.fn() }));

import { loadDraft, resetDrafts, saveDraft } from '@/features/chat/drafts';
import { discard, enqueue, retry, startOutbox, stopOutbox, useOutbox } from '@/features/chat/outbox';

const draft = (id: string) => ({ id, conversationId: 'c', type: 'text' as const, text: id, replyTo: null, attachment: null });
const settled = (check: () => void) => vi.waitFor(check, { timeout: 4000 });
const sentIds = () => repository.commitMessage.mock.calls.map((call) => call[1].id);

beforeEach(async () => {
  await stopOutbox(true);
  vi.resetAllMocks();
  repository.commitMessage.mockResolvedValue(undefined);
  repository.messageExists.mockResolvedValue(false);
  repository.currentQuote.mockResolvedValue(null);
  // A refused message is logged on purpose; keep that out of the test output.
  vi.spyOn(console, 'error').mockImplementation(() => {});
  // Node has no IndexedDB, so this exercises the in-memory fallback.
  await startOutbox('alice', () => true);
});

describe('outbox', () => {
  it('sends in order and removes delivered messages', async () => {
    await enqueue(draft('1'));
    await enqueue(draft('2'));
    await settled(() => expect(useOutbox.getState().items).toEqual([]));
    expect(sentIds()).toEqual(['1', '2']);
  });

  it('retries a passing rejection by itself, keeping the order', async () => {
    repository.commitMessage.mockRejectedValueOnce(new Error('too fast'));
    await enqueue(draft('1'));
    await enqueue(draft('2'));
    await settled(() => expect(useOutbox.getState().items).toEqual([]));
    expect(sentIds()).toEqual(['1', '1', '2']);
  });

  it('marks a repeatedly rejected message as failed and resends the same ID on retry', async () => {
    repository.commitMessage.mockRejectedValue(new Error('rejected'));
    await enqueue(draft('1'));
    await settled(() => expect(useOutbox.getState().items[0]?.status).toBe('failed'));
    expect(sentIds()).toEqual(['1', '1', '1']);
    repository.commitMessage.mockResolvedValue(undefined);
    await retry('1');
    await settled(() => expect(useOutbox.getState().items).toEqual([]));
    expect(sentIds()).toEqual(['1', '1', '1', '1']);
  });

  it('removes quoted words when the original was deleted while the reply waited', async () => {
    repository.commitMessage.mockRejectedValueOnce(new Error('rejected'));
    repository.currentQuote.mockResolvedValue({ id: 'q', senderId: 'bob', type: 'text', preview: 'Message deleted' });
    await enqueue({ ...draft('1'), replyTo: { id: 'q', senderId: 'bob', type: 'text', preview: 'secret' } });
    await settled(() => expect(useOutbox.getState().items).toEqual([]));
    expect(repository.commitMessage.mock.calls[1]![1].replyTo.preview).toBe('Message deleted');
  });

  it('treats a rejection for an already delivered ID as success', async () => {
    repository.commitMessage.mockRejectedValueOnce(new Error('already exists'));
    repository.messageExists.mockResolvedValue(true);
    await enqueue(draft('1'));
    await settled(() => expect(useOutbox.getState().items).toEqual([]));
    expect(repository.commitMessage).toHaveBeenCalledTimes(1);
  });

  it('lets a failed message be discarded without blocking later ones', async () => {
    repository.commitMessage.mockImplementation(async (_uid, item) => {
      if (item.id === '1') throw new Error('rejected');
    });
    await enqueue(draft('1'));
    await enqueue(draft('2'));
    await settled(() => expect(useOutbox.getState().items.map((i) => i.id)).toEqual(['1']));
    await discard('1');
    expect(useOutbox.getState().items).toEqual([]);
  });

  it('clears queued messages on sign-out', async () => {
    repository.commitMessage.mockReturnValue(new Promise(() => {}));
    await enqueue(draft('1'));
    await stopOutbox(true);
    expect(useOutbox.getState().items).toEqual([]);
  });
});

describe('device storage while it is still opening', () => {
  beforeEach(async () => { await stopOutbox(true); resetDrafts(); });

  it('keeps text typed before storage opened', async () => {
    const early = loadDraft('c');
    saveDraft('c', 'typed just now');
    await startOutbox('alice', () => true);
    await expect(early).resolves.toBe('typed just now');
  });

  it('holds a message sent early until storage is ready, then delivers it', async () => {
    const queued = enqueue(draft('1'));
    expect(repository.commitMessage).not.toHaveBeenCalled();
    await startOutbox('alice', () => true);
    await queued;
    await settled(() => expect(sentIds()).toEqual(['1']));
  });

  it('ignores an open that finishes after sign-out', async () => {
    const starting = startOutbox('alice', () => true);
    await stopOutbox(true);
    await starting;
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(repository.commitMessage).not.toHaveBeenCalled();
    expect(useOutbox.getState().items).toEqual([]);
  });
});
