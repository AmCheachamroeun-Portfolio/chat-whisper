// What cleanup-uploads.mjs does, kept apart from its start-up so it can be tested
// against stand-ins. Everything it touches is passed in.
export const BATCH = 200;
const DAY = 86_400_000;

/**
 * @param {object} tools
 * @param {any} tools.db           Admin Firestore
 * @param {any} tools.cloudinary   Configured Cloudinary SDK
 * @param {any} tools.Timestamp    Admin Firestore's Timestamp
 * @param {string} tools.projectId
 * @param {boolean} tools.remove   False lists what was found and changes nothing.
 * @param {(line: string) => void} [tools.log]
 * @param {(line: string) => void} [tools.warn]
 * @param {() => number} [tools.now]
 */
export function createCleaner({ db, cloudinary, Timestamp, projectId, remove, log = console.log, warn = console.error, now = Date.now }) {
  const media = db.collection('media');

  // IDs, kinds and sizes only: file names are private.
  const describe = (doc) => {
    const m = doc.data();
    const age = Math.round((now() - m.createdAt.toMillis()) / DAY);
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

  /** Moves a record between states in one step. False if something else moved it first. */
  const swapStatus = (ref, from, to) => db.runTransaction(async (tx) => {
    const status = (await tx.get(ref)).data()?.status;
    if (status !== from && status !== to) return false;
    tx.update(ref, { status: to });
    return true;
  });

  async function cleanUnfinished({ hours }) {
    const cutoff = now() - hours * 3_600_000;
    const pending = await media.where('status', '==', 'pending').limit(BATCH).get();
    const old = pending.docs.filter((d) => (d.data().createdAt?.toMillis() ?? Infinity) < cutoff);
    log(`Project ${projectId}: ${old.length} unfinished upload(s) older than ${hours} hours.`);
    let removed = 0;
    for (const doc of old) {
      log(`  ${describe(doc)}`);
      if (!remove) continue;
      // Set aside first: from then on the app refuses to complete it. One that has
      // just been completed is left alone.
      if (!(await swapStatus(doc.ref, 'pending', 'retiring'))) continue;
      try {
        await destroy(doc);
        removed += 1;
      } catch {
        await swapStatus(doc.ref, 'retiring', 'pending').catch(() => {});
        warn('    The file could not be removed; the record is kept.');
      }
    }
    log(remove ? `Removed ${removed}.` : 'Preview only. Add --delete to remove these.');
    if (pending.size === BATCH) log('There may be more: run it again.');
    return { found: old.length, removed };
  }

  async function cleanUnreferenced({ days, max, after = 0 }) {
    const cutoff = Timestamp.fromMillis(now() - days * DAY);
    log(`Project ${projectId}: looking for completed uploads older than ${days} days that nothing points to.`);

    // Ordered by age alone, so no composite index is needed; status is checked here.
    const base = () => media.where('createdAt', '<', cutoff).orderBy('createdAt');
    let query = (after ? base().startAfter(Timestamp.fromMillis(after)) : base()).limit(BATCH);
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
        // 'retiring' means a removal stopped half way; it is checked again.
        if (status !== 'ready' && status !== 'retiring') continue;
        if (await isReferenced(doc)) {
          if (status === 'retiring' && remove) await swapStatus(doc.ref, 'retiring', 'ready');
          continue;
        }
        listed += 1;
        log(`  ${describe(doc)}`);
        if (!remove) continue;
        // While 'retiring', the rules and the server refuse new uses. Then look once more.
        if (!(await swapStatus(doc.ref, 'ready', 'retiring'))) continue;
        try {
          if (await isReferenced(doc)) {
            await swapStatus(doc.ref, 'retiring', 'ready');
            log('    Now in use; left alone.');
            continue;
          }
          if (await destroy(doc)) files += 1;
          removed += 1;
        } catch {
          // A record that was already set aside stays that way: it may belong to a deleted message.
          if (status === 'ready') await swapStatus(doc.ref, 'retiring', 'ready').catch(() => {});
          warn('    The file could not be removed; the record is kept.');
        }
      }
      examined += page.size;
      last = page.docs.at(-1);
      query = base().startAfter(last).limit(BATCH);
      if (page.size < BATCH) { last = null; break; }
    }
    log(`\nExamined ${examined} record(s); ${listed} unreferenced.`);
    log(remove ? `Removed ${removed} record(s) and ${files} file(s).` : 'Preview only. Add --delete to remove these.');
    if (last) log(`Stopped at the --max limit. Continue with --after=${last.data().createdAt.toMillis()}`);
    return { examined, listed, removed, files };
  }

  return { cleanUnfinished, cleanUnreferenced, isReferenced };
}
