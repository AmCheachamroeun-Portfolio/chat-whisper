// Shared start-up for the owner maintenance scripts. Credentials come from the
// environment (see each script's header) and are never printed.
import { cert, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';

export function requireEnv(names) {
  const missing = names.filter((n) => !process.env[n]?.trim() || process.env[n].startsWith('YOUR_'));
  if (missing.length) {
    console.error(`Missing: ${missing.join(', ')}`);
    process.exit(1);
  }
  return process.env;
}

export function connect(extra = []) {
  const env = requireEnv(['FIREBASE_ADMIN_PROJECT_ID', 'FIREBASE_ADMIN_CLIENT_EMAIL', 'FIREBASE_ADMIN_PRIVATE_KEY', ...extra]);
  initializeApp({
    projectId: env.FIREBASE_ADMIN_PROJECT_ID,
    credential: cert({
      projectId: env.FIREBASE_ADMIN_PROJECT_ID,
      clientEmail: env.FIREBASE_ADMIN_CLIENT_EMAIL,
      privateKey: env.FIREBASE_ADMIN_PRIVATE_KEY.trim().replace(/^"([\s\S]*)"$/, '$1').replace(/\\n/g, '\n'),
    }),
  });
  return { db: getFirestore(), env, projectId: env.FIREBASE_ADMIN_PROJECT_ID };
}
