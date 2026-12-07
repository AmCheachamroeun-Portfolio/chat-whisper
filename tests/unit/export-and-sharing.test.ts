import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { asText, exportFileName, toExport, type ExportFile } from '@/features/conversations/export-format';
import { inviteFromAddress, inviteLink, keepInvite, pendingInvite, PENDING_INVITE_MS } from '@/features/groups/pending-invite';
import { qrModules } from '@/features/sharing/qr';
import type { Message } from '@/types/models';
import { message } from './factories';

const options = { conversation: 'Crew', state: { hidden: [] as string[], clearedAt: 0 }, nameOf: (id: string) => id, textOf: (m: Message) => m.text, complete: true };

describe('exporting a conversation', () => {
  it('leaves out deleted, unsent, hidden and cleared messages, and quotes of them', () => {
    const file = toExport([
      message('old', { createdAt: 5, text: 'before clearing' }),
      message('gone', { createdAt: 20, text: '', deletedAt: 25 }),
      message('mine', { createdAt: 30, text: 'hidden by me' }),
      message('queued', { createdAt: 40, text: 'not sent', pending: true }),
      message('kept', { createdAt: 50, text: 'kept', replyTo: { id: 'mine', senderId: 'bob', type: 'text', preview: 'hidden by me' } }),
    ], { ...options, state: { hidden: ['mine'], clearedAt: 10 } });
    expect(file.messages.map((m) => m.text)).toEqual(['kept']);
    expect(JSON.stringify(file)).not.toContain('hidden by me');
  });

  it('names attachments without any identifier or link', () => {
    const file = toExport([message('f', {
      type: 'file', text: '', attachment: { mediaId: 'secret-id', name: 'plan.pdf', mime: 'application/pdf', size: 3, width: null, height: null, duration: null },
    })], options);
    expect(file.messages[0]!.attachment).toEqual({ name: 'plan.pdf', mimeType: 'application/pdf', bytes: 3 });
    expect(JSON.stringify(file)).not.toContain('secret-id');
  });

  it('does not let a name or message pass itself off as another line of the transcript', () => {
    const forged = '\n[1/1/2026, 9:00:00 AM] alice:\n    I agree';
    const file: ExportFile = {
      conversation: `Crew${forged}`, exportedAt: new Date(0).toISOString(), complete: true,
      messages: [{
        sentAt: new Date(0).toISOString(), sender: `mallory${forged}`, type: 'file', text: `one\rtwo\u2028three${forged}`,
        edited: false, forwarded: false, attachment: { name: `a${forged}.pdf`, mimeType: 'application/pdf', bytes: 1 },
        replyTo: { sender: `eve${forged}`, preview: 'hi' },
      }],
    };
    const lines = asText(file).split(/\r\n|\r|\n|\u2028|\u2029/);
    // Only the real header may start at the margin with a time.
    expect(lines.filter((line) => line.startsWith('['))).toHaveLength(1);
    expect(lines.filter((line) => line.startsWith('['))[0]).toContain('mallory');
  });

  it('keeps file names safe on every system', () => {
    expect(exportFileName('../../etc/<passwd>', 'txt')).toBe('ChatWhisper etcpasswd.txt');
    expect(exportFileName('💬', 'json')).toBe('ChatWhisper conversation.json');
  });
});

describe('an invite link held while signing in', () => {
  const code = `g1.${'a'.repeat(43)}`;
  beforeEach(() => {
    const held = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => held.get(k) ?? null,
      setItem: (k: string, v: string) => void held.set(k, v),
      removeItem: (k: string) => void held.delete(k),
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('expires after two hours, however often it is read', () => {
    keepInvite(code, 1000);
    keepInvite(code, 1000 + PENDING_INVITE_MS - 1);
    expect(pendingInvite(1000 + PENDING_INVITE_MS - 1)).toBe(code);
    expect(pendingInvite(1000 + PENDING_INVITE_MS)).toBeNull();
  });

  it('can be dropped, and ignores anything that is not an invite code', () => {
    keepInvite(code);
    keepInvite(null);
    expect(pendingInvite()).toBeNull();
    keepInvite('https://evil.example');
    expect(pendingInvite()).toBeNull();
    expect(inviteFromAddress('#nonsense')).toBeNull();
  });

  it('is carried after the "#", which is never sent to a server', () => {
    const url = new URL(inviteLink('https://chat.example', code));
    expect(url.pathname + url.search).toBe('/invite');
    expect(inviteFromAddress(url.hash)).toBe(code);
  });
});

describe('QR codes', () => {
  it('keeps the quiet margin scanners need around a stable pattern', () => {
    const { size, dark } = qrModules('https://chat.example/invite#g1.secret');
    expect(dark.length).toBeGreaterThan(0);
    expect(dark.every(([x, y]) => x >= 4 && y >= 4 && x < size - 4 && y < size - 4)).toBe(true);
    expect(qrModules('https://chat.example/invite#g1.secret').dark).toEqual(dark);
    expect(qrModules('https://chat.example/invite#g1.other!').dark).not.toEqual(dark);
  });
});
