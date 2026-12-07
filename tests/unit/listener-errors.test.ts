import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const client = vi.hoisted(() => ({ user: { uid: 'u1' } as { uid: string } | null }));
vi.mock('@/lib/firebase/client', () => ({ auth: () => ({ currentUser: client.user }), firebase: () => ({ db: {} }) }));

import {
  clearListenerFailure, failureCode, failureHint, reportListenerFailure, resetListenerFailures, setupKind, useSetupProblems,
} from '@/lib/firebase/listener-errors';

let logged: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  client.user = { uid: 'u1' };
  resetListenerFailures();
  logged = vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => logged.mockRestore());

describe('naming a failed read', () => {
  it('reads the code from Firebase errors, with or without the prefix', () => {
    expect(failureCode({ code: 'permission-denied' })).toBe('permission-denied');
    expect(failureCode({ code: 'firestore/failed-precondition' })).toBe('failed-precondition');
    expect(failureCode(new Error('x'))).toBe('unknown');
    expect(failureCode(null)).toBe('unknown');
  });

  it('points a refusal at the rules and a missing index at the indexes, and nothing else at the project', () => {
    expect(setupKind('permission-denied')).toBe('rules');
    expect(setupKind('failed-precondition')).toBe('index');
    expect(setupKind('unavailable')).toBeNull();
    expect(failureHint('permission-denied')).toMatch(/firestore\.rules/);
    expect(failureHint('failed-precondition')).toMatch(/firestore\.indexes\.json/);
    expect(failureHint('unavailable')).toMatch(/connection/);
  });
});

describe('recording a failed read', () => {
  it('logs one line with the code and what to do, and records a setup problem', () => {
    expect(reportListenerFailure('contact requests', { code: 'permission-denied' })).toBe('permission-denied');
    expect(logged).toHaveBeenCalledTimes(1);
    const line = String(logged.mock.calls[0]![0]);
    expect(line).toContain('[ChatWhisper] contact requests could not be loaded (permission-denied)');
    expect(line).toContain('firestore.rules');
    expect(useSetupProblems.getState().failures).toEqual({ 'contact requests': 'rules' });
  });

  it('does not call a dropped connection a setup problem', () => {
    reportListenerFailure('notifications', { code: 'unavailable' });
    expect(useSetupProblems.getState().failures).toEqual({});
  });

  it('forgets a failure once the same read works again, and on reset', () => {
    reportListenerFailure('your chats', { code: 'failed-precondition' });
    reportListenerFailure('notifications', { code: 'permission-denied' });
    clearListenerFailure('your chats');
    expect(useSetupProblems.getState().failures).toEqual({ notifications: 'rules' });
    resetListenerFailures();
    expect(useSetupProblems.getState().failures).toEqual({});
  });

  it('stays quiet while signing out, when every listener is refused', () => {
    client.user = null;
    reportListenerFailure('your chats', { code: 'permission-denied' });
    expect(logged).not.toHaveBeenCalled();
    expect(useSetupProblems.getState().failures).toEqual({});
  });
});
