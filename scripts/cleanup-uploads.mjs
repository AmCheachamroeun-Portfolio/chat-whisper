// Owner maintenance tool (not part of the app or its build). Nothing runs it by itself,
// and without --delete it only lists what it found.
//
// Unfinished uploads (default): started but never completed. Such a record can't be
// attached to a message or used as a picture.
//
//   node --env-file=.env.local scripts/cleanup-uploads.mjs
//   node --env-file=.env.local scripts/cleanup-uploads.mjs --delete
//   --hours=72   minimum age, never below 24
//
// Unreferenced uploads: completed, but no message, profile or group points to them,
// for example because the app closed before the message was sent.
//
//   node --env-file=.env.local scripts/cleanup-uploads.mjs --unreferenced
//   node --env-file=.env.local scripts/cleanup-uploads.mjs --unreferenced --delete
//   --days=60    minimum age, never below 35: an unsent message can wait on a device for 30
//   --max=5000   most records examined in one run
//   --after=<n>  continue where an earlier run said it stopped
//
// Before deleting for real: take a Firestore export, read the preview, and note that a
// file removed from Cloudinary can't be brought back.
import { v2 as cloudinary } from 'cloudinary';
import { Timestamp } from 'firebase-admin/firestore';
import { connect } from './lib/admin.mjs';
import { BATCH, createCleaner } from './lib/cleanup.mjs';

const remove = process.argv.includes('--delete');
const unreferenced = process.argv.includes('--unreferenced');
const option = (name, fallback, minimum) => {
  const given = Number(process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback);
  return Number.isFinite(given) ? Math.max(minimum, given) : fallback;
};

const { db, env, projectId } = connect(['CLOUDINARY_CLOUD_NAME', 'CLOUDINARY_API_KEY', 'CLOUDINARY_API_SECRET']);
cloudinary.config({ cloud_name: env.CLOUDINARY_CLOUD_NAME, api_key: env.CLOUDINARY_API_KEY, api_secret: env.CLOUDINARY_API_SECRET });
const cleaner = createCleaner({ db, cloudinary, Timestamp, projectId, remove });

try {
  if (unreferenced) {
    await cleaner.cleanUnreferenced({ days: option('days', 60, 35), max: option('max', 5000, BATCH), after: option('after', 0, 0) });
  } else {
    await cleaner.cleanUnfinished({ hours: option('hours', 48, 24) });
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
