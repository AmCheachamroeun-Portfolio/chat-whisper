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

const BATCH = 200;
const DAY = 86_400_000;
const remove = process.argv.includes('--delete');
const unreferenced = process.argv.includes('--unreferenced');
const option = (name, fallback, minimum) => {
  const given = Number(process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback);
  return Number.isFinite(given) ? Math.max(minimum, given) : fallback;
};

const { db, env, projectId } = connect(['CLOUDINARY_CLOUD_NAME', 'CLOUDINARY_API_KEY', 'CLOUDINARY_API_SECRET']);
cloudinary.config({ cloud_name: env.CLOUDINARY_CLOUD_NAME, api_key: env.CLOUDINARY_API_KEY, api_secret: env.CLOUDINARY_API_SECRET });
const media = db.collection('media');

// IDs, kinds and sizes only: file names are private.
const describe = (doc) => {
  const m = doc.data();
  const age = Math.round((Date.now() - m.createdAt.toMillis()) / DAY);
  return `${doc.id}  ${m.purpose}/${m.kind}  ${m.bytes} bytes  ${age} d old`;
};

/** Whether anything still points to this upload record. Errs towards "yes". */
async function isReferenced(doc) {
  const m = doc.data();
  const found = async (query) => !(await query.limit(1).get()).empty;
  if (m.purpose === 'attachment') {
    if (!m.conversationId) return true;
    return found(db.collection('conversations').doc(m.conversationId).collection('messages').where('attachment.mediaId', '==', doc.id));
  }
  if (m.purpose === 'avatar') {
    return (await found(db.collection('publicProfiles').where('avatarMediaId', '==', doc.id)))
      || (!!m.url && found(db.collection('publicProfiles').where('avatarUrl', '==', m.url)));
  }
  if (m.purpose === 'groupAvatar') {
    return (await found(db.collection('conversations').where('avatarMediaId', '==', doc.id)))
      || (!!m.url && found(db.collection('conversations').where('avatarUrl', '==', m.url)));
  }
  return true; // an unknown kind of record is left alone
}

/** Removes the file unless another record (a forwarded copy) uses it, then the record. */
async function destroy(doc) {
  const m = doc.data();
  const sharing = await media.where('publicId', '==', m.publicId).limit(2).get();
  if (sharing.size <= 1) {
    const { result } = await cloudinary.uploader.destroy(m.publicId, { resource_type: m.resourceType, type: m.deliveryType, invalidate: true });
    if (result !== 'ok' && result !== 'not found') throw new Error('Cloudinary refused');
  }
  await doc.ref.delete();
  return sharing.size <= 1;
}

const swapStatus = (ref, from, to) => db.runTransaction(async (tx) => {
  const status = (await tx.get(ref)).data()?.status;
  if (status !== from && status !== to) return false;
  tx.update(ref, { status: to });
  return true;
});

async function cleanUnfinished() {
  const hours = option('hours', 48, 24);
  const cutoff = Date.now() - hours * 3_600_000;
  const pending = await media.where('status', '==', 'pending').limit(BATCH).get();
  const old = pending.docs.filter((d) => (d.data().createdAt?.toMillis() ?? Infinity) < cutoff);
  console.log(`Project ${projectId}: ${old.length} unfinished upload(s) older than ${hours} hours.`);
  let removed = 0;
  for (const doc of old) {
    console.log(`  ${describe(doc)}`);
    if (!remove) continue;
    // Checked again right before removing, in case it has just been completed.
    if ((await doc.ref.get()).data()?.status !== 'pending') continue;
    try {
      await destroy(doc);
      removed += 1;
    } catch {
      console.error('    The file could not be removed; the record is kept.');
    }
  }
  console.log(remove ? `Removed ${removed}.` : 'Preview only. Add --delete to remove these.');
  if (pending.size === BATCH) console.log('There may be more: run it again.');
}

async function cleanUnreferenced() {
  const days = option('days', 60, 35);
  const max = option('max', 5000, BATCH);
  const after = option('after', 0, 0);
  const cutoff = Timestamp.fromMillis(Date.now() - days * DAY);
  console.log(`Project ${projectId}: looking for completed uploads older than ${days} days that nothing points to.`);

  // Ordered by age alone, so no composite index is needed; status is checked here.
  let query = media.where('createdAt', '<', cutoff).orderBy('createdAt').limit(BATCH);
  if (after) query = query.startAfter(Timestamp.fromMillis(after));
  let examined = 0;
  let listed = 0;
  let removed = 0;
  let files = 0;
  let last = null;
  while (examined < max) {
    const page = await query.get();
    if (page.empty) { last = null; break; }
    for (const doc of page.docs) {
      const status = doc.data().status;
      // 'retiring' means an earlier run stopped half way; it is checked again.
      if (status !== 'ready' && status !== 'retiring') continue;
      if (await isReferenced(doc)) {
        if (status === 'retiring' && remove) await swapStatus(doc.ref, 'retiring', 'ready');
        continue;
      }
      listed += 1;
      console.log(`  ${describe(doc)}`);
      if (!remove) continue;
      // While 'retiring', the rules and the server refuse new uses. Then look once more.
      if (!(await swapStatus(doc.ref, 'ready', 'retiring'))) continue;
      try {
        if (await isReferenced(doc)) {
          await swapStatus(doc.ref, 'retiring', 'ready');
          console.log('    Now in use; left alone.');
          continue;
        }
        if (await destroy(doc)) files += 1;
        removed += 1;
      } catch {
        await swapStatus(doc.ref, 'retiring', 'ready').catch(() => {});
        console.error('    The file could not be removed; the record is kept.');
      }
    }
    examined += page.size;
    last = page.docs.at(-1);
    query = media.where('createdAt', '<', cutoff).orderBy('createdAt').startAfter(last).limit(BATCH);
    if (page.size < BATCH) { last = null; break; }
  }
  console.log(`\nExamined ${examined} record(s); ${listed} unreferenced.`);
  console.log(remove ? `Removed ${removed} record(s) and ${files} file(s).` : 'Preview only. Add --delete to remove these.');
  if (last) console.log(`Stopped at the --max limit. Continue with --after=${last.data().createdAt.toMillis()}`);
}

try {
  await (unreferenced ? cleanUnreferenced() : cleanUnfinished());
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
