import 'server-only';
import { isPlaceholder } from '@/lib/env/client';

export class ConfigurationError extends Error {
  constructor(public readonly missing: string[]) {
    super(`Missing server configuration: ${missing.join(', ')}`);
    this.name = 'ConfigurationError';
  }
}

function required<K extends string>(names: K[]): Record<K, string> {
  const missing = names.filter((n) => isPlaceholder(process.env[n]));
  if (missing.length) throw new ConfigurationError(missing);
  return Object.fromEntries(names.map((n) => [n, process.env[n]!.trim()])) as Record<K, string>;
}

/** Hosting dashboards often store the key with literal "\n" sequences or wrapping quotes. */
export const normalisePrivateKey = (key: string): string =>
  key.trim().replace(/^"([\s\S]*)"$/, '$1').replace(/\\n/g, '\n');

export const usingEmulators = (): boolean => Boolean(process.env.FIRESTORE_EMULATOR_HOST);

export function adminEnv() {
  if (usingEmulators()) {
    // Emulator mode never uses real credentials, and only works with demo- projects in production builds.
    const projectId = process.env.FIREBASE_ADMIN_PROJECT_ID ?? 'demo-chatwhisper';
    if (process.env.NODE_ENV === 'production' && !projectId.startsWith('demo-')) {
      throw new ConfigurationError(['FIRESTORE_EMULATOR_HOST must not be set in production']);
    }
    return { projectId, credential: null, databaseURL: process.env.NEXT_PUBLIC_FIREBASE_DATABASE_URL! };
  }
  const v = required([
    'FIREBASE_ADMIN_PROJECT_ID',
    'FIREBASE_ADMIN_CLIENT_EMAIL',
    'FIREBASE_ADMIN_PRIVATE_KEY',
    'NEXT_PUBLIC_FIREBASE_DATABASE_URL',
  ]);
  return {
    projectId: v.FIREBASE_ADMIN_PROJECT_ID,
    databaseURL: v.NEXT_PUBLIC_FIREBASE_DATABASE_URL,
    credential: {
      projectId: v.FIREBASE_ADMIN_PROJECT_ID,
      clientEmail: v.FIREBASE_ADMIN_CLIENT_EMAIL,
      privateKey: normalisePrivateKey(v.FIREBASE_ADMIN_PRIVATE_KEY),
    },
  };
}

export function cloudinaryEnv() {
  return required(['CLOUDINARY_CLOUD_NAME', 'CLOUDINARY_API_KEY', 'CLOUDINARY_API_SECRET']);
}
