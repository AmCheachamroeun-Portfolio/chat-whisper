import { beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';

const mocks = vi.hoisted(() => ({ verifyIdToken: vi.fn(), enforceRateLimit: vi.fn() }));
vi.mock('@/server/firebase-admin', () => ({
  adminAuth: () => ({ verifyIdToken: mocks.verifyIdToken }), adminDb: () => ({}), adminRtdb: () => ({}),
}));
vi.mock('@/server/rate-limit', () => ({ enforceRateLimit: mocks.enforceRateLimit }));

import { ConfigurationError } from '@/server/env';
import { ApiError } from '@/server/errors';
import { route } from '@/server/http';

const handler = vi.fn();
const POST = route({ rateLimit: 'profile', body: z.object({ name: z.string() }) }, handler);

const call = async (init: { token?: string | null; body?: string } = {}) => {
  const headers: Record<string, string> = {};
  if (init.token !== null) headers.authorization = `Bearer ${init.token ?? 'valid'}`;
  const response = await POST(new Request('http://test.local/api/x', { method: 'POST', headers, body: init.body ?? '{"name":"a"}' }), { params: Promise.resolve({}) });
  return { status: response.status, body: await response.json() };
};

beforeEach(() => {
  vi.resetAllMocks();
  vi.spyOn(console, 'error').mockImplementation(() => {});
  mocks.verifyIdToken.mockResolvedValue({ uid: 'alice', email: 'a@example.com', email_verified: true, auth_time: 1 });
});

describe('API route protection', () => {
  it('rejects requests without a token', async () => {
    expect((await call({ token: null })).status).toBe(401);
    expect(handler).not.toHaveBeenCalled();
  });

  it('rejects invalid tokens without leaking why', async () => {
    mocks.verifyIdToken.mockRejectedValue(new Error('signature mismatch for key abc'));
    const result = await call();
    expect(result.status).toBe(401);
    expect(JSON.stringify(result.body)).not.toContain('abc');
  });

  it('rejects unverified email addresses', async () => {
    mocks.verifyIdToken.mockResolvedValue({ uid: 'alice', email_verified: false });
    expect((await call()).body.code).toBe('email_unverified');
    expect(handler).not.toHaveBeenCalled();
  });

  it('identifies the caller from the token, never from the body', async () => {
    handler.mockResolvedValue({ done: true });
    await call({ body: '{"name":"a","uid":"mallory"}' });
    expect(handler.mock.calls[0]![0].caller.uid).toBe('alice');
    expect(handler.mock.calls[0]![0].body).toEqual({ name: 'a' });
  });

  it.each([['{', 400], ['{"name":5}', 400], [`{"name":"${'x'.repeat(20_000)}"}`, 413]])('rejects a bad body', async (body, status) => {
    expect((await call({ body })).status).toBe(status);
    expect(handler).not.toHaveBeenCalled();
  });

  it('applies the rate limit before doing any work', async () => {
    mocks.enforceRateLimit.mockRejectedValue(new ApiError(429, 'Slow down.', 'rate_limited'));
    expect((await call()).status).toBe(429);
    expect(handler).not.toHaveBeenCalled();
  });

  it('reports missing configuration without naming internals to the client', async () => {
    handler.mockRejectedValue(new ConfigurationError(['CLOUDINARY_API_SECRET']));
    const result = await call();
    expect(result.status).toBe(503);
    expect(JSON.stringify(result.body)).not.toContain('CLOUDINARY');
  });

  it('hides unexpected errors', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    handler.mockRejectedValue(new Error('database password is hunter2'));
    const result = await call();
    expect(result).toEqual({ status: 500, body: { error: 'Something went wrong. Try again.', code: 'internal' } });
    expect(vi.mocked(console.error).mock.calls.flat().join(' ')).not.toContain('hunter2');
    vi.unstubAllEnvs();
  });
});
