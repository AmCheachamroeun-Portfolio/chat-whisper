import 'server-only';
import { FieldValue, type Transaction } from 'firebase-admin/firestore';
import { adminDb, adminRtdb } from './firebase-admin';

/**
 * Realtime Database rules cannot read Firestore, so the server mirrors just enough:
 *   members/{cid}/{uid}              who may see and send typing state
 *   access/{target}/{viewer}/{cid}   who may see target's presence (one leaf per shared conversation)
 *   blocks/{blocker}/{blocked}       presence is hidden in both directions
 */
export function mirrorUpdates(cid: string, before: string[], after: string[]): Record<string, true | null> {
  const updates: Record<string, true | null> = {};
  const remaining = new Set(after);
  for (const uid of new Set([...before, ...after])) {
    updates[`members/${cid}/${uid}`] = remaining.has(uid) ? true : null;
    if (!remaining.has(uid)) updates[`typing/${cid}/${uid}`] = null;
    for (const other of new Set([...before, ...after])) {
      if (other === uid) continue;
      updates[`access/${uid}/${other}/${cid}`] = remaining.has(uid) && remaining.has(other) ? true : null;
    }
  }
  return updates;
}

export const sameMembers = (a: string[], b: string[]) => a.length === b.length && a.every((id) => b.includes(id));

const repairs = () => adminDb().collection('mirrorRepairs');

const memberIdsOf = async (cid: string): Promise<string[]> =>
  ((await adminDb().collection('conversations').doc(cid).get()).data()?.memberIds as string[] | undefined) ?? [];

/** Short pauses between attempts ride out a passing network or database error. */
export async function withRetry<T>(work: () => Promise<T>, attempts = 3, delayMs = 150): Promise<T> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await work();
    } catch (error) {
      if (attempt >= attempts) throw error;
      await new Promise((resolve) => setTimeout(resolve, delayMs * attempt));
    }
  }
}

/**
 * Writes the mirror from what Firestore says now, not from what a request saw earlier,
 * then checks that nothing changed meanwhile. This stops a slow "add" request from
 * restoring access that a newer "remove" request has just taken away.
 * `touched` lists everyone who may need access revoked.
 */
export async function reconcileMembership(cid: string, touched: string[]): Promise<void> {
  const seen = new Set(touched);
  let current = await memberIdsOf(cid);
  for (let round = 0; round < 4; round += 1) {
    current.forEach((id) => seen.add(id));
    const updates = mirrorUpdates(cid, [...seen], current);
    if (Object.keys(updates).length) await adminRtdb().ref().update(updates);
    const latest = await memberIdsOf(cid);
    if (sameMembers(current, latest)) return;
    current = latest;
  }
  throw new Error('Membership kept changing.');
}

const repairNote = (touched: string[]) => ({ uids: FieldValue.arrayUnion(...touched), requestedAt: FieldValue.serverTimestamp() });

/**
 * For changes that take access away. Records the mirror work in the same transaction
 * as the membership change, so it is not forgotten if the request stops between the
 * two writes. `syncMembership` removes the record once the mirror has been written.
 */
export function queueMirrorRepair(tx: Transaction, cid: string, touched: string[]) {
  tx.set(repairs().doc(cid), repairNote(touched), { merge: true });
}

/** Writes the mirror, including anyone still named in a waiting record, then removes that record. */
async function settle(cid: string, touched: string[]): Promise<void> {
  const ref = repairs().doc(cid);
  const note = await ref.get();
  const queued = (note.data()?.uids as string[] | undefined) ?? [];
  await reconcileMembership(cid, [...new Set([...touched, ...queued])]);
  // Only remove the record if nothing was added to it while we worked.
  if (note.exists) await ref.delete(note.updateTime ? { lastUpdateTime: note.updateTime } : undefined);
}

/**
 * Firestore is authoritative, so the request still succeeds if the mirror cannot be
 * written. The unfinished work is recorded and completed by a later request.
 */
export async function syncMembership(cid: string, before: string[], after: string[]): Promise<void> {
  const touched = [...new Set([...before, ...after])];
  try {
    await withRetry(() => settle(cid, touched));
  } catch {
    console.error('[mirror] membership sync failed');
    await repairs().doc(cid)
      .set(repairNote(touched), { merge: true })
      .catch(() => console.error('[mirror] repair could not be queued'));
  }
}

const DRAIN_EVERY_MS = 60_000;
let drainedAt = 0;

/**
 * Lets any ordinary request finish waiting repairs, at most once a minute on each
 * server instance, so a removed person's access does not wait for the next group change.
 */
export async function drainMirrorRepairsOccasionally(now = Date.now()): Promise<void> {
  if (now - drainedAt < DRAIN_EVERY_MS) return;
  drainedAt = now;
  await drainMirrorRepairs();
}

/** Completes mirror writes that failed or were cut short. Costs one read when there are none. Never throws. */
export async function drainMirrorRepairs(max = 5): Promise<void> {
  const failed = () => console.error('[mirror] pending repair failed');
  let waiting;
  try {
    waiting = (await repairs().limit(max).get()).docs;
  } catch {
    return failed();
  }
  // One record that cannot be completed must not hold back the others.
  for (const doc of waiting) await settle(doc.id, []).catch(failed);
}
