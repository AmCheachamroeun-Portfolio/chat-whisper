import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Regression tests for username search: the query must be one the security rules and the
 * composite index (`discoverable` + `username`) allow, and a failed search must never be
 * reported as "No matches".
 */
const firestore = vi.hoisted(() => ({ getDocs: vi.fn() }));

vi.mock('@/lib/firebase/client', () => ({ firebase: () => ({ db: {} }) }));
vi.mock('firebase/firestore', () => ({
  collection: (_db: unknown, name: string) => ({ collection: name }),
  doc: vi.fn(),
  getDoc: vi.fn(),
  where: (field: string, op: string, value: unknown) => ({ where: [field, op, value] }),
  orderBy: (field: string) => ({ orderBy: field }),
  startAt: (value: string) => ({ startAt: value }),
  endAt: (value: string) => ({ endAt: value }),
  limit: (count: number) => ({ limit: count }),
  query: (...parts: unknown[]) => parts,
  getDocs: firestore.getDocs,
}));

import { emptySearchMessage } from '@/features/contacts/use-people-search';
import { searchProfiles } from '@/features/profile/profiles';

beforeEach(() => { firestore.getDocs.mockReset(); });

describe('username search query', () => {
  it('asks for discoverable people ordered by username, capped at the 20 the rules allow', async () => {
    firestore.getDocs.mockResolvedValue({ docs: [] });
    await searchProfiles('Yuha', 50);
    const parts = firestore.getDocs.mock.calls[0]![0] as Array<Record<string, unknown>>;
    expect(parts).toContainEqual({ collection: 'publicProfiles' });
    expect(parts).toContainEqual({ where: ['discoverable', '==', true] });
    expect(parts).toContainEqual({ orderBy: 'username' });
    expect(parts).toContainEqual({ startAt: 'yuha' });
    expect(parts).toContainEqual({ endAt: 'yuha' });
    const cap = parts.find((p) => 'limit' in p)?.limit as number;
    expect(cap).toBeGreaterThan(0);
    expect(cap).toBeLessThanOrEqual(20);
  });

  it('does not ask the database for terms that are too short or not usernames', async () => {
    await expect(searchProfiles('y')).resolves.toEqual([]);
    await expect(searchProfiles('no spaces')).resolves.toEqual([]);
    expect(firestore.getDocs).not.toHaveBeenCalled();
  });

  it('passes a database failure on instead of turning it into an empty result', async () => {
    const failure = Object.assign(new Error('The query requires an index.'), { code: 'failed-precondition' });
    firestore.getDocs.mockRejectedValue(failure);
    let caught: unknown = null;
    try { await searchProfiles('yuha'); } catch (error) { caught = error; }
    expect(caught).toBe(failure);
    expect((caught as { code?: string }).code).toBe('failed-precondition');
  });
});

describe('what an empty search says', () => {
  it('never reports a failed search as "No matches"', () => {
    const failed = emptySearchMessage('yuha', true);
    expect(failed.title).not.toBe('No matches');
    expect(failed.title).toMatch(/search/i);
  });

  it('reports a search that found nobody as "No matches"', () => {
    expect(emptySearchMessage('yuha', false).title).toBe('No matches');
    expect(emptySearchMessage('y', false).body).toMatch(/two characters/i);
  });
});
