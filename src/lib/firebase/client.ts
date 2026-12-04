import { getApp, getApps, initializeApp, type FirebaseApp } from 'firebase/app';
import { connectAuthEmulator, getAuth, type Auth } from 'firebase/auth';
import { connectDatabaseEmulator, getDatabase, type Database } from 'firebase/database';
import {
  clearIndexedDbPersistence,
  connectFirestoreEmulator,
  initializeFirestore,
  memoryLocalCache,
  persistentLocalCache,
  persistentMultipleTabManager,
  terminate,
  type Firestore,
} from 'firebase/firestore';
import { firebaseConfig, isFirebaseConfigured, useEmulators } from '../env/client';

/** Upper bound for Firestore's offline cache; least recently used documents are evicted. */
const CACHE_BYTES = 40 * 1024 * 1024;

interface Services {
  app: FirebaseApp;
  auth: Auth;
  db: Firestore;
  rtdb: Database;
}

let services: Services | null = null;
let authInstance: Auth | null = null;

function app(): FirebaseApp {
  if (!isFirebaseConfigured) throw new Error('Firebase is not configured. See docs/SETUP.md.');
  return getApps().length ? getApp() : initializeApp(firebaseConfig);
}

/** The app alone, for services that don't need the database. */
export const firebaseApp = (): FirebaseApp => app();

export function auth(): Auth {
  if (!authInstance) {
    authInstance = getAuth(app());
    if (useEmulators) connectAuthEmulator(authInstance, 'http://127.0.0.1:9099', { disableWarnings: true });
  }
  return authInstance;
}

function create(): Services {
  const firebaseApp = app();
  const canPersist = typeof window !== 'undefined' && 'indexedDB' in window;
  const db = initializeFirestore(firebaseApp, {
    // Firestore falls back to memory by itself if IndexedDB cannot be opened.
    localCache: canPersist
      ? persistentLocalCache({ cacheSizeBytes: CACHE_BYTES, tabManager: persistentMultipleTabManager() })
      : memoryLocalCache(),
  });
  const rtdb = getDatabase(firebaseApp);
  if (useEmulators) {
    connectFirestoreEmulator(db, '127.0.0.1', 8080);
    connectDatabaseEmulator(rtdb, '127.0.0.1', 9000);
  }
  return { app: firebaseApp, auth: auth(), db, rtdb };
}

export function firebase(): Services {
  services ??= create();
  return services;
}

/** Removes every cached Firestore document from this browser. Reload afterwards. */
export async function destroyFirestoreCache(): Promise<void> {
  const { db } = firebase();
  await terminate(db);
  await clearIndexedDbPersistence(db);
  services = null;
}
