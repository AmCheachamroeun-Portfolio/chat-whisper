import { beforeEach, describe, expect, it, vi } from 'vitest';

const calls = vi.hoisted(() => ({ api: vi.fn(), toast: vi.fn(), toastError: vi.fn(), drafts: new Map<string, string>() }));

vi.mock('@/lib/firebase/client', () => ({ firebase: () => ({}) }));
vi.mock('@/services/api', () => ({ api: calls.api, ClientError: class extends Error {} }));
vi.mock('@/stores/toast', () => ({ toast: calls.toast, toastError: calls.toastError }));
vi.mock('@/features/chat/drafts', () => ({
  loadDraft: async (cid: string) => calls.drafts.get(cid) ?? '',
  saveDraft: (cid: string, text: string) => void calls.drafts.set(cid, text),
}));

import { useSession } from '@/features/auth/session';
import { cancelContactRequest, openRequestDialog, sendContactRequest, useRequestDialog } from '@/features/requests/store';
import { directConversationId } from '@/lib/constants';

const cid = directConversationId('alice', 'bob');

beforeEach(() => {
  vi.clearAllMocks();
  calls.drafts.clear();
  useSession.setState({ uid: 'alice' });
});

describe('the note written with a contact request', () => {
  it('travels with a request that is sent', async () => {
    calls.api.mockResolvedValue({ status: 'sent' });
    await expect(sendContactRequest('bob', 'hello')).resolves.toBe(true);
    expect(calls.api).toHaveBeenCalledWith('/api/requests', { body: { action: 'send', userId: 'bob', note: 'hello' } });
    expect(calls.drafts.size).toBe(0);
  });

  it('is kept as a draft when the two turn out to be connected already', async () => {
    calls.api.mockResolvedValue({ status: 'connected' });
    await sendContactRequest('bob', 'hello');
    expect(calls.drafts.get(cid)).toBe('hello');
    expect(calls.toast).toHaveBeenCalledWith(expect.stringContaining('draft'));
  });

  it('does not replace something already typed there', async () => {
    calls.drafts.set(cid, 'typed earlier');
    calls.api.mockResolvedValue({ status: 'connected' });
    await sendContactRequest('bob', 'hello');
    expect(calls.drafts.get(cid)).toBe('typed earlier\nhello');
  });

  it('keeps the dialog open when sending fails', async () => {
    calls.api.mockRejectedValue(new Error('offline'));
    await expect(sendContactRequest('bob', 'hello')).resolves.toBe(false);
    expect(calls.drafts.size).toBe(0);
  });
});

describe('cancelling and the dialog', () => {
  it('cancels through the server and says so', async () => {
    calls.api.mockResolvedValue({ ok: true });
    await expect(cancelContactRequest('bob')).resolves.toBe(true);
    expect(calls.api).toHaveBeenCalledWith('/api/requests', { body: { action: 'cancel', userId: 'bob' } });
    expect(calls.toast).toHaveBeenCalledWith('Request cancelled');
  });

  it('does not claim success when it failed', async () => {
    calls.api.mockRejectedValue(new Error('offline'));
    await expect(cancelContactRequest('bob')).resolves.toBe(false);
    expect(calls.toast).not.toHaveBeenCalledWith('Request cancelled');
  });

  it('tells the person that the one they asked has been notified', async () => {
    calls.api.mockResolvedValue({ status: 'sent' });
    await sendContactRequest('bob', '');
    expect(calls.toast).toHaveBeenCalledWith(expect.stringContaining('notified'));
  });

  it('opens for a person, and remembers when they only take chats from contacts', () => {
    openRequestDialog('bob');
    expect(useRequestDialog.getState()).toEqual({ userId: 'bob', required: false });
    openRequestDialog('bob', true);
    expect(useRequestDialog.getState()).toEqual({ userId: 'bob', required: true });
  });
});
