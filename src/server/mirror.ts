import 'server-only';
import { adminRtdb } from './firebase-admin';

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

/**
 * Firestore is authoritative. If this mirror write fails the request still succeeds;
 * clients repair it through POST /api/presence/sync.
 */
export async function syncMembership(cid: string, before: string[], after: string[]): Promise<void> {
  const updates = mirrorUpdates(cid, before, after);
  if (!Object.keys(updates).length) return;
  try {
    await adminRtdb().ref().update(updates);
  } catch {
    console.error('[mirror] membership sync failed');
  }
}
