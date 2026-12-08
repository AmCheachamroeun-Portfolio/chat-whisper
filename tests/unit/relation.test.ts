import { describe, expect, it } from 'vitest';
import { notificationText } from '@/features/notifications/text';
import {
  canRequest, newIncoming, relationLabel, relationOf, REQUEST_CAPTION, requestStatus, SAVE_CAPTION,
} from '@/features/requests/relation';

const none = { self: false, blocked: false, incoming: false, outgoing: false, saved: false, connected: false };

describe('how you stand with someone', () => {
  it('is nothing until something has happened', () => {
    expect(relationOf(none)).toBe('none');
    expect(relationLabel('none')).toBeNull();
  });

  it('keeps saving someone apart from being connected to them', () => {
    expect(relationOf({ ...none, saved: true })).toBe('saved');
    expect(relationOf({ ...none, saved: true, connected: true })).toBe('connected');
    expect(relationLabel('saved')).toBe('In your contacts');
    expect(relationLabel('connected')).toBe('Connected');
  });

  it('shows a waiting request in either direction ahead of a saved contact', () => {
    expect(relationOf({ ...none, saved: true, outgoing: true })).toBe('outgoing');
    expect(relationOf({ ...none, saved: true, incoming: true })).toBe('incoming');
    expect(relationOf({ ...none, outgoing: true, incoming: true })).toBe('incoming');
    expect(relationLabel('outgoing')).toBe('Request pending');
    expect(relationLabel('incoming')).toBe('Sent you a request');
  });

  it('puts yourself and anyone blocked first', () => {
    expect(relationOf({ ...none, self: true, saved: true })).toBe('self');
    expect(relationOf({ ...none, blocked: true, incoming: true, saved: true })).toBe('blocked');
  });
});

describe('when asking to connect makes sense', () => {
  it('is allowed for strangers and for people only saved privately', () => {
    expect(canRequest('none')).toBe(true);
    expect(canRequest('saved')).toBe(true);
  });

  it('is not offered while one is waiting, once connected, or for yourself and blocked people', () => {
    for (const r of ['incoming', 'outgoing', 'connected', 'self', 'blocked'] as const) expect(canRequest(r)).toBe(false);
  });
});

describe('the words that tell the two actions apart', () => {
  it('says that saving a contact does not notify them, and that a request does', () => {
    expect(SAVE_CAPTION('Ian')).toMatch(/isn’t told/);
    expect(REQUEST_CAPTION('Ian')).toMatch(/notified/);
    expect(SAVE_CAPTION('Ian')).not.toBe(REQUEST_CAPTION('Ian'));
  });

  it('names a received request in the notification list', () => {
    expect(notificationText({ type: 'request_received', conversationName: '' }, 'Jiwoo')).toBe('Jiwoo sent you a contact request');
  });
});

describe('where a received request stands', () => {
  const waiting = [{ from: 'jiwoo' }];

  it('is waiting while it is still in the live list, whatever was stored', () => {
    expect(requestStatus({}, waiting, 'jiwoo')).toBe('waiting');
    expect(requestStatus({ outcome: 'cancelled' }, waiting, 'jiwoo')).toBe('waiting');
  });

  it('otherwise says how it ended', () => {
    expect(requestStatus({ outcome: 'accepted' }, [], 'jiwoo')).toBe('accepted');
    expect(requestStatus({ outcome: 'declined' }, [], 'jiwoo')).toBe('declined');
    expect(requestStatus({ outcome: 'cancelled' }, [], 'jiwoo')).toBe('cancelled');
  });

  it('is simply closed when nothing recorded why, and ignores other people’s requests', () => {
    expect(requestStatus({}, [], 'jiwoo')).toBe('closed');
    expect(requestStatus({}, [{ from: 'cara' }], 'jiwoo')).toBe('closed');
  });
});

describe('noticing a new request', () => {
  it('reports each sender once', () => {
    const known = new Set<string>();
    expect(newIncoming(known, [{ from: 'a' }])).toEqual(['a']);
    expect(newIncoming(known, [{ from: 'a' }])).toEqual([]);
    expect(newIncoming(known, [{ from: 'a' }, { from: 'b' }])).toEqual(['b']);
  });

  it('reports someone again only after they were gone from the list and were forgotten', () => {
    const known = new Set<string>();
    newIncoming(known, [{ from: 'a' }]);
    expect(newIncoming(known, [])).toEqual([]);
    known.delete('a');
    expect(newIncoming(known, [{ from: 'a' }])).toEqual(['a']);
  });
});
