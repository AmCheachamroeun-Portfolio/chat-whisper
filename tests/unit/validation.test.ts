import { describe, expect, it } from 'vitest';
import { authErrorMessage, safeNextPath } from '@/features/auth/errors';
import { directConversationId, LIMITS } from '@/lib/constants';
import {
  createGroupSchema, createProfileSchema, emailSchema, groupActionSchema, idSchema, mediaSignSchema,
  passwordSchema, updateProfileSchema, usernameSchema, validateUpload,
} from '@/lib/validation/schemas';

describe('usernames and registration', () => {
  it('normalises case and whitespace so names cannot be duplicated by styling', () => {
    expect(usernameSchema.parse('  Mina_Ok ')).toBe('mina_ok');
  });

  it.each(['ab', 'a'.repeat(21), 'has space', 'dash-ed', 'éclair', 'admin', 'ChatWhisper'])('rejects %j', (value) => {
    expect(usernameSchema.safeParse(value).success).toBe(false);
  });

  it('requires a reasonable email and password', () => {
    expect(emailSchema.safeParse('person@example.com').success).toBe(true);
    expect(emailSchema.safeParse('person@').success).toBe(false);
    expect(passwordSchema.safeParse('longenough1').success).toBe(true);
    for (const weak of ['short1', 'onlyletters', '1234567890']) expect(passwordSchema.safeParse(weak).success).toBe(false);
  });

  it('strips fields a client is not allowed to set', () => {
    const parsed = createProfileSchema.parse({ username: 'mina', displayName: 'Mina', role: 'owner', email: 'x@y.z' });
    expect(parsed).toEqual({ username: 'mina', displayName: 'Mina', bio: '' });
    expect(updateProfileSchema.safeParse({}).success).toBe(false);
    expect(updateProfileSchema.safeParse({ avatarUrl: 'https://example.com/x.png' }).success).toBe(false);
  });
});

describe('identifiers', () => {
  it('rejects path separators', () => {
    expect(idSchema.safeParse('a/b').success).toBe(false);
    expect(idSchema.safeParse('..').success).toBe(false);
  });

  it('produces one direct conversation ID regardless of who starts', () => {
    expect(directConversationId('bob', 'alice')).toBe(directConversationId('alice', 'bob'));
  });
});

describe('groups', () => {
  it('limits membership size', () => {
    const memberIds = Array.from({ length: LIMITS.groupMembers }, (_, i) => `u${i}`);
    expect(createGroupSchema.safeParse({ name: 'x', memberIds }).success).toBe(false);
    expect(createGroupSchema.safeParse({ name: 'x', memberIds: [] }).success).toBe(false);
  });

  it('cannot assign the owner role directly', () => {
    expect(groupActionSchema.safeParse({ action: 'setRole', memberId: 'u1', role: 'owner' }).success).toBe(false);
  });
});

describe('upload validation', () => {
  const file = { kind: 'file' as const, name: 'notes.pdf', mime: 'application/pdf', size: 100 };

  it('accepts supported types', () => {
    expect(validateUpload(file)).toBeNull();
    expect(validateUpload({ kind: 'voice', name: 'v.webm', mime: 'audio/webm;codecs=opus', size: 10 })).toBeNull();
  });

  it.each(['page.html', 'icon.svg', 'run.exe', 'script.js', 'noextension'])('rejects %s', (name) => {
    expect(validateUpload({ ...file, name })).toMatch(/isn't allowed/);
  });

  it('enforces size limits, with a smaller one for avatars', () => {
    expect(validateUpload({ ...file, size: LIMITS.fileBytes + 1 })).toMatch(/or smaller/);
    expect(validateUpload({ ...file, size: 0 })).toMatch(/empty/);
    const image = { kind: 'image' as const, name: 'a.png', mime: 'image/png', size: LIMITS.avatarBytes + 1 };
    expect(validateUpload(image)).toBeNull();
    expect(validateUpload({ ...image, purpose: 'avatar' })).toMatch(/or smaller/);
  });

  it('requires a conversation for attachments and images for avatars', () => {
    expect(mediaSignSchema.safeParse({ purpose: 'attachment', ...file }).success).toBe(false);
    expect(mediaSignSchema.safeParse({ purpose: 'avatar', ...file }).success).toBe(false);
  });
});

describe('redirects and auth errors', () => {
  it('only follows same-site paths', () => {
    expect(safeNextPath('/chats/abc')).toBe('/chats/abc');
    for (const bad of ['https://evil.test', '//evil.test', '/\\evil.test', 'javascript:alert(1)', null]) {
      expect(safeNextPath(bad)).toBe('/chats');
    }
  });

  it('rejects paths a browser would read as another site', () => {
    // Browsers drop tabs and newlines inside a URL, turning these into "//evil.test".
    for (const bad of ['/\t/evil.test', '/\n/evil.test', '/\r/evil.test', '/ok\\..\\x', '/..//evil.test', 'chats']) {
      expect(safeNextPath(bad)).toBe('/chats');
    }
  });

  it('keeps the query and hash of a same-site path', () => {
    expect(safeNextPath('/chats/abc?find=1#last')).toBe('/chats/abc?find=1#last');
  });

  it('does not reveal which part of a sign-in was wrong, or leak raw errors', () => {
    expect(authErrorMessage({ code: 'auth/user-not-found' })).toBe(authErrorMessage({ code: 'auth/invalid-credential' }));
    expect(authErrorMessage(new Error('secret internal detail'))).toBe('Something went wrong. Try again.');
  });
});
