import { getApp, getApps, initializeApp, type FirebaseApp } from 'firebase/app';
import { getToken, initializeAppCheck, ReCaptchaEnterpriseProvider, type AppCheck } from 'firebase/app-check';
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
import { appCheckSiteKey, firebaseConfig, isFirebaseConfigured, useEmulators } from '../env/client';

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

let appCheck: AppCheck | null = null;
let memoryOnly = false;

function app(): FirebaseApp {
  if (!isFirebaseConfigured) throw new Error('Firebase is not configured. See docs/SETUP.md.');
  const instance = getApps().length ? getApp() : initializeApp(firebaseConfig);
  // Started before any other service, so their requests carry its token too.
  if (!appCheck && appCheckSiteKey && typeof window !== 'undefined') {
    try {
      appCheck = initializeAppCheck(instance, {
        provider: new ReCaptchaEnterpriseProvider(appCheckSiteKey),
        isTokenAutoRefreshEnabled: true,
      });
    } catch { /* already started, as happens during development reloads */ }
  }
  return instance;
}

/** Proof for our own API that a request comes from this app. Empty while App Check is off. */
export async function appCheckHeaders(): Promise<Record<string, string>> {
  if (!appCheck) return {};
  try {
    return { 'X-Firebase-AppCheck': (await getToken(appCheck)).token };
  } catch {
    // The server decides whether a request without proof is acceptable.
    return {};
  }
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
  const canPersist = !memoryOnly && typeof window !== 'undefined' && 'indexedDB' in window;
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

/** For the rest of this page's life, neither reads nor writes the cache saved on this device. */
export function avoidSavedCache() {
  memoryOnly = true;
}

/** Removes every cached Firestore document from this browser. Reload afterwards. */
export async function destroyFirestoreCache(): Promise<void> {
  const { db } = firebase();
  try {
    await terminate(db);
    await clearIndexedDbPersistence(db);
  } finally {
    // A closed database can't be used again, whether or not clearing worked.
    services = null;
  }
}
