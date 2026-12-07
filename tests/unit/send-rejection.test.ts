import { beforeEach, describe, expect, it, vi } from 'vitest';

/** A message the server refuses must end up visibly failed, with the reason in the console. */
const repository = vi.hoisted(() => ({ commitMessage: vi.fn(), messageExists: vi.fn(), currentQuote: vi.fn() }));
vi.mock('@/features/chat/repository', () => repository);
vi.mock('@/features/notifications/push', () => ({ announceMessage: vi.fn() }));

import { enqueue, startOutbox, stopOutbox, useOutbox } from '@/features/chat/outbox';

const draft = (id: string) => ({ id, conversationId: 'c', type: 'text' as const, text: id, replyTo: null, attachment: null });

beforeEach(async () => {
  await stopOutbox(true);
  vi.resetAllMocks();
  repository.messageExists.mockResolvedValue(false);
  repository.currentQuote.mockResolvedValue(null);
  await startOutbox('alice', () => true);
});

describe('a message the database refuses', () => {
  it('is marked failed and the refusal is logged with its code', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    repository.commitMessage.mockRejectedValue(Object.assign(new Error('Missing or insufficient permissions.'), { code: 'permission-denied' }));
    await enqueue(draft('1'));
    await vi.waitFor(() => expect(useOutbox.getState().items[0]?.status).toBe('failed'), { timeout: 4000 });
    expect(errors).toHaveBeenCalledTimes(1);
    expect(errors).toHaveBeenCalledWith(expect.stringContaining('permission-denied'));
    errors.mockRestore();
  });

  it('is still logged when the error carries no code', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    repository.commitMessage.mockRejectedValue(new Error('boom'));
    await enqueue(draft('1'));
    await vi.waitFor(() => expect(useOutbox.getState().items[0]?.status).toBe('failed'), { timeout: 4000 });
    expect(errors).toHaveBeenCalledWith(expect.stringContaining('unknown'));
    errors.mockRestore();
  });
});
