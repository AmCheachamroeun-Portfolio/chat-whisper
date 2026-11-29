import 'fake-indexeddb/auto';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/features/chat/repository', () => ({ commitMessage: vi.fn(), messageExists: vi.fn() }));

import { hydrateDrafts, loadDraft, resetDrafts, saveDraft } from '@/features/chat/drafts';
import { localStore, startOutbox, stopOutbox } from '@/features/chat/outbox';

describe('drafts after a reload', () => {
  it('are returned to a screen that mounts before storage has opened', async () => {
    await startOutbox('alice', () => true);
    saveDraft('c1', 'half a thought');
    await vi.waitFor(async () => expect(await (await localStore()).getDraft('c1')).toBe('half a thought'));
    await stopOutbox(false);
    resetDrafts();

    const early = loadDraft('c1');
    const list = hydrateDrafts();
    await startOutbox('alice', () => true);
    await expect(early).resolves.toBe('half a thought');
    await list;
    await stopOutbox(true);
  });
});
