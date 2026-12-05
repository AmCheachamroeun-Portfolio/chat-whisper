/**
 * Client-safe configuration. Each variable is referenced literally so Next.js
 * can inline it. Validation never throws: a missing value disables the feature
 * and shows a setup notice, so builds succeed without credentials.
 */
const raw = {
  appUrl: process.env.NEXT_PUBLIC_APP_URL,
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
  databaseURL: process.env.NEXT_PUBLIC_FIREBASE_DATABASE_URL,
  // Optional: only push notifications need these two.
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  vapidKey: process.env.NEXT_PUBLIC_FIREBASE_VAPID_KEY,
  // Optional: turns on App Check in the browser.
  appCheckSiteKey: process.env.NEXT_PUBLIC_FIREBASE_APPCHECK_SITE_KEY,
};

export const isPlaceholder = (value: string | undefined | null): boolean =>
  !value || !value.trim() || value.trim().startsWith('YOUR_');

const REQUIRED: Record<Exclude<keyof typeof raw, 'appUrl' | 'messagingSenderId' | 'vapidKey' | 'appCheckSiteKey'>, string> = {
  apiKey: 'NEXT_PUBLIC_FIREBASE_API_KEY',
  authDomain: 'NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN',
  projectId: 'NEXT_PUBLIC_FIREBASE_PROJECT_ID',
  appId: 'NEXT_PUBLIC_FIREBASE_APP_ID',
  databaseURL: 'NEXT_PUBLIC_FIREBASE_DATABASE_URL',
};

export const missingClientVariables: string[] = Object.entries(REQUIRED)
  .filter(([key]) => isPlaceholder(raw[key as keyof typeof REQUIRED]))
  .map(([, name]) => name);

export const isFirebaseConfigured = missingClientVariables.length === 0;

export const useEmulators = process.env.NEXT_PUBLIC_USE_FIREBASE_EMULATORS === 'true';

/** A reCAPTCHA Enterprise site key, or '' when App Check is off. */
export const appCheckSiteKey = useEmulators || isPlaceholder(raw.appCheckSiteKey) ? '' : raw.appCheckSiteKey!.trim();

export const vapidKey = raw.vapidKey ?? '';
export const isPushConfigured = isFirebaseConfigured && !useEmulators && !isPlaceholder(raw.messagingSenderId) && !isPlaceholder(raw.vapidKey);

export const firebaseConfig = {
  apiKey: raw.apiKey ?? '',
  authDomain: raw.authDomain ?? '',
  projectId: raw.projectId ?? '',
  appId: raw.appId ?? '',
  databaseURL: raw.databaseURL ?? '',
  ...(isPlaceholder(raw.messagingSenderId) ? {} : { messagingSenderId: raw.messagingSenderId }),
};

export function appUrl(): string {
  if (!isPlaceholder(raw.appUrl)) {
    try {
      return new URL(raw.appUrl!).origin;
    } catch {
      /* fall through to the local default */
    }
  }
  return 'http://localhost:3000';
}
