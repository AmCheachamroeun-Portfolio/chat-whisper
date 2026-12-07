import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';

/**
 * Static checks on the Firebase files in the repository. They cannot say what is deployed,
 * but they stop the files from drifting away from what the code asks the database for, and
 * from the shape of the records the server creates.
 */
vi.mock('firebase-admin/firestore', async () => {
  const { FieldValue } = await import('../stubs/fake-admin-firestore');
  return { FieldValue, Timestamp: { fromMillis: (ms: number) => ms, now: () => 1 } };
});
vi.mock('@/server/firebase-admin', async () => {
  const { fakeDb } = await import('../stubs/fake-admin-firestore');
  return { adminDb: () => fakeDb };
});

import { newMember, newReadState } from '@/server/services/shared';

interface IndexField { fieldPath: string; order?: string; arrayConfig?: string }
interface Index { collectionGroup: string; queryScope: string; fields: IndexField[] }
interface Override { collectionGroup: string; fieldPath: string; indexes: Array<{ order: string; queryScope: string }> }

const indexes = JSON.parse(readFileSync('firestore.indexes.json', 'utf8')) as { indexes: Index[]; fieldOverrides: Override[] };
const hasIndex = (group: string, fields: IndexField[]) => indexes.indexes.some((i) =>
  i.collectionGroup === group && i.queryScope === 'COLLECTION' && JSON.stringify(i.fields) === JSON.stringify(fields));

describe('composite indexes the app queries need', () => {
  it('my conversations: members containing me, newest first', () => {
    expect(hasIndex('conversations', [
      { fieldPath: 'memberIds', arrayConfig: 'CONTAINS' }, { fieldPath: 'lastActivityAt', order: 'DESCENDING' },
    ])).toBe(true);
  });

  it('shared photos, videos, files and voice: one type, newest first', () => {
    expect(hasIndex('messages', [{ fieldPath: 'type', order: 'ASCENDING' }, { fieldPath: 'createdAt', order: 'DESCENDING' }])).toBe(true);
  });

  it('username search: discoverable people ordered by username', () => {
    expect(hasIndex('publicProfiles', [{ fieldPath: 'discoverable', order: 'ASCENDING' }, { fieldPath: 'username', order: 'ASCENDING' }])).toBe(true);
  });

  it('clean-up of a person’s membership records across conversations', () => {
    const override = indexes.fieldOverrides.find((o) => o.collectionGroup === 'members' && o.fieldPath === 'uid');
    expect(override?.indexes).toContainEqual({ order: 'ASCENDING', queryScope: 'COLLECTION_GROUP' });
  });
});

describe('records the server creates and the rules that guard them', () => {
  const rules = readFileSync('firestore.rules', 'utf8');
  const block = (name: string) => {
    const start = rules.indexOf(`match /${name}`);
    expect(start).toBeGreaterThan(-1);
    return rules.slice(start, start + 1600);
  };

  it('a new member record holds no read position, and a new conversation gets a private one', () => {
    expect(Object.keys(newMember('alice', 'member')).sort()).toEqual(['joinedAt', 'lastSentAt', 'role', 'uid']);
    expect(Object.keys(newReadState()).sort()).toEqual(['lastReadAt', 'readCount']);
  });

  it('the member rule does not demand a read position that new member records no longer have', () => {
    // Older rules required `readCount is int` here, which refuses the first message in any new conversation.
    const members = block('members/{memberId}').split('match /receipts')[0]!;
    expect(members).not.toMatch(/request\.resource\.data\.readCount is int/);
  });

  it('read positions are readable by their owner, which the chat waits for', () => {
    expect(block('readStates/{cid}')).toMatch(/allow read, delete: if isSelf\(userId\)/);
  });
});

describe('Realtime Database rules', () => {
  const rules = JSON.parse(readFileSync('database.rules.json', 'utf8')) as {
    rules: { '.read': boolean; '.write': boolean; prefs: { $uid: Record<string, unknown> } };
  };

  it('deny everything that is not listed', () => {
    expect(rules.rules['.read']).toBe(false);
    expect(rules.rules['.write']).toBe(false);
  });

  it('accept the typing preference the settings screen saves', () => {
    expect(rules.rules.prefs.$uid).toHaveProperty('showTyping');
  });
});
