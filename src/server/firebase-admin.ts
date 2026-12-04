import 'server-only';
import { cert, getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getDatabase } from 'firebase-admin/database';
import { getFirestore } from 'firebase-admin/firestore';
import { adminEnv, ConfigurationError } from './env';

// Initialised on first request, never at import time, so builds need no credentials.
export function adminApp() {
  if (getApps().length) return getApp();
  const env = adminEnv();
  try {
    return initializeApp({
      projectId: env.projectId,
      databaseURL: env.databaseURL,
      ...(env.credential ? { credential: cert(env.credential) } : {}),
    });
  } catch {
    // Never include the SDK message: it can echo parts of the key.
    throw new ConfigurationError(['FIREBASE_ADMIN_PRIVATE_KEY (invalid format)']);
  }
}

export const adminAuth = () => getAuth(adminApp());
export const adminDb = () => getFirestore(adminApp());
export const adminRtdb = () => getDatabase(adminApp());
