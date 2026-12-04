// Owner maintenance tool (not part of the app or its build). Nothing runs it by itself.
//
// Finds uploads that were started but never finished. Such a record can't be attached
// to a message or used as a picture, so removing it affects nothing anyone can see.
// Finished uploads are never touched, even if they appear unused.
//
// Preview (changes nothing):  node --env-file=.env.local scripts/cleanup-uploads.mjs
// Remove what was listed:     node --env-file=.env.local scripts/cleanup-uploads.mjs --delete
// Options: --hours=72 (minimum age, never below 24)
import { v2 as cloudinary } from 'cloudinary';
import { cert, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';

const BATCH = 200;
const remove = process.argv.includes('--delete');
const asked = Number(process.argv.find((a) => a.startsWith('--hours='))?.slice(8) ?? 48);
const hours = Number.isFinite(asked) ? Math.max(24, asked) : 48;

const NAMES = ['FIREBASE_ADMIN_PROJECT_ID', 'FIREBASE_ADMIN_CLIENT_EMAIL', 'FIREBASE_ADMIN_PRIVATE_KEY',
  'CLOUDINARY_CLOUD_NAME', 'CLOUDINARY_API_KEY', 'CLOUDINARY_API_SECRET'];
const missing = NAMES.filter((n) => !process.env[n]?.trim() || process.env[n].startsWith('YOUR_'));
if (missing.length) {
  console.error(`Missing: ${missing.join(', ')}`);
  process.exit(1);
}
const env = process.env;
initializeApp({
  projectId: env.FIREBASE_ADMIN_PROJECT_ID,
  credential: cert({
    projectId: env.FIREBASE_ADMIN_PROJECT_ID,
    clientEmail: env.FIREBASE_ADMIN_CLIENT_EMAIL,
    privateKey: env.FIREBASE_ADMIN_PRIVATE_KEY.trim().replace(/^"([\s\S]*)"$/, '$1').replace(/\\n/g, '\n'),
  }),
});
cloudinary.config({ cloud_name: env.CLOUDINARY_CLOUD_NAME, api_key: env.CLOUDINARY_API_KEY, api_secret: env.CLOUDINARY_API_SECRET });

const media = getFirestore().collection('media');
const cutoff = Date.now() - hours * 3_600_000;
const pending = await media.where('status', '==', 'pending').limit(BATCH).get();
const old = pending.docs.filter((d) => (d.data().createdAt?.toMillis() ?? Infinity) < cutoff);

console.log(`Project ${env.FIREBASE_ADMIN_PROJECT_ID}: ${old.length} unfinished upload(s) older than ${hours} hours.`);
let removed = 0;
for (const doc of old) {
  const m = doc.data();
  // IDs and sizes only: file names are private.
  console.log(`  ${doc.id}  ${m.kind}  ${m.bytes} bytes  ${Math.round((Date.now() - m.createdAt.toMillis()) / 3_600_000)} h old`);
  if (!remove) continue;
  // Checked again right before removing, in case it has just been completed.
  if ((await doc.ref.get()).data()?.status !== 'pending') continue;
  const shared = await media.where('publicId', '==', m.publicId).limit(2).get();
  if (shared.size > 1) continue;
  try {
    await cloudinary.uploader.destroy(m.publicId, { resource_type: m.resourceType, type: m.deliveryType, invalidate: true });
  } catch {
    console.error(`    The file could not be removed; the record is kept.`);
    continue;
  }
  await doc.ref.delete();
  removed += 1;
}
console.log(remove ? `Removed ${removed}.` : 'Preview only. Add --delete to remove these.');
if (pending.size === BATCH) console.log('There may be more: run it again.');
