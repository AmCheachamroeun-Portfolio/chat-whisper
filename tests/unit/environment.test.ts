import { afterEach, describe, expect, it, vi } from 'vitest';
import { isPlaceholder } from '@/lib/env/client';
import { adminEnv, cloudinaryEnv, ConfigurationError, normalisePrivateKey } from '@/server/env';

afterEach(() => vi.unstubAllEnvs());

describe('environment handling', () => {
  it('treats empty and placeholder values as missing', () => {
    for (const value of [undefined, '', '  ', 'YOUR_FIREBASE_API_KEY']) expect(isPlaceholder(value)).toBe(true);
    expect(isPlaceholder('real-value')).toBe(false);
  });

  it('restores newlines in a private key however the host stored it', () => {
    const expected = '-----BEGIN-----\nabc\n-----END-----';
    expect(normalisePrivateKey('"-----BEGIN-----\\nabc\\n-----END-----"')).toBe(expected);
    expect(normalisePrivateKey(expected)).toBe(expected);
  });

  it('names missing variables without echoing any value', () => {
    vi.stubEnv('FIRESTORE_EMULATOR_HOST', '');
    vi.stubEnv('CLOUDINARY_CLOUD_NAME', 'visible-name');
    vi.stubEnv('CLOUDINARY_API_KEY', 'YOUR_CLOUDINARY_API_KEY');
    vi.stubEnv('CLOUDINARY_API_SECRET', '');
    expect(() => cloudinaryEnv()).toThrow(ConfigurationError);
    expect(() => cloudinaryEnv()).toThrow('Missing server configuration: CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET');
  });

  it('refuses emulator mode against a real project in production', () => {
    vi.stubEnv('FIRESTORE_EMULATOR_HOST', '127.0.0.1:8080');
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('FIREBASE_ADMIN_PROJECT_ID', 'my-real-project');
    expect(() => adminEnv()).toThrow(ConfigurationError);
    vi.stubEnv('FIREBASE_ADMIN_PROJECT_ID', 'demo-chatwhisper');
    expect(adminEnv().credential).toBeNull();
  });
});
