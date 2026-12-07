import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const verifyToken = vi.hoisted(() => vi.fn());
vi.mock('firebase-admin/app-check', () => ({ getAppCheck: () => ({ verifyToken }) }));
vi.mock('@/server/firebase-admin', () => ({ adminApp: () => ({}) }));

import { verifyApp } from '@/server/app-check';

const request = (token?: string) =>
  new Request('http://test.local/api/x', { headers: token ? { 'x-firebase-appcheck': token } : {} });
const refused = { status: 401, code: 'app_check_failed' };

beforeEach(() => {
  verifyToken.mockReset().mockResolvedValue({});
  vi.stubEnv('APP_CHECK_ENFORCE', 'true');
  vi.stubEnv('FIRESTORE_EMULATOR_HOST', '');
});
afterEach(() => vi.unstubAllEnvs());

describe('App Check', () => {
  it.each(['', 'false', 'TRUE', '1'])('is off unless the setting is exactly "true" (%s)', async (value) => {
    vi.stubEnv('APP_CHECK_ENFORCE', value);
    await expect(verifyApp(request())).resolves.toBeUndefined();
    expect(verifyToken).not.toHaveBeenCalled();
  });

  it('refuses a request without a token when enforced', async () => {
    await expect(verifyApp(request())).rejects.toMatchObject(refused);
  });

  it('refuses a bad token without saying why', async () => {
    verifyToken.mockRejectedValue(new Error('kid abc is unknown'));
    const error = await verifyApp(request('bad')).catch((e: Error) => e);
    expect(error).toMatchObject(refused);
    expect((error as Error).message).not.toContain('abc');
  });

  it('accepts a valid token', async () => {
    await expect(verifyApp(request('good'))).resolves.toBeUndefined();
    expect(verifyToken).toHaveBeenCalledWith('good');
  });

  it('is skipped against the local emulators', async () => {
    vi.stubEnv('FIRESTORE_EMULATOR_HOST', '127.0.0.1:8080');
    await expect(verifyApp(request())).resolves.toBeUndefined();
  });
});
