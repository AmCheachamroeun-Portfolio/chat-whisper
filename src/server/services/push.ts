import 'server-only';
import { createHash } from 'node:crypto';
import { Timestamp, type DocumentData } from 'firebase-admin/firestore';
import { getMessaging, type Message as PushMessage } from 'firebase-admin/messaging';
import { previewText } from '@/features/chat/model';
import { LIMITS } from '@/lib/constants';
import { ApiError, forbidden } from '../errors';
import { adminApp, adminDb } from '../firebase-admin';
import { blockRef, conversationRef, profileRef } from './shared';

/**
 * Push notifications through Firebase Cloud Messaging. Device identifiers live in
 * collections no client can read or write. Nothing in a notification is taken
 * from the request: the message is read back from the database and every
 * recipient's membership, blocking, muting and privacy choices are applied here.
 */
const devicesOf = (uid: string) => adminDb().collection('pushDevices').doc(uid);
const ownerOf = (hash: string) => adminDb().collection('pushTokens').doc(hash);
const hashOf = (fid: string) => createHash('sha256').update(fid).digest('hex').slice(0, 40);

interface Device { fid: string; updatedAt: number }
type Devices = Record<string, Device>;

/** A message can only be announced shortly after it was written. */
const FRESH_MS = 5 * 60_000;

export async function registerDevice(uid: string, fid: string) {
  const hash = hashOf(fid);
  await adminDb().runTransaction(async (tx) => {
    const [ownerSnap, mineSnap] = await tx.getAll(ownerOf(hash), devicesOf(uid));
    const previous = ownerSnap!.data()?.uid as string | undefined;
    const theirsSnap = previous && previous !== uid ? await tx.get(devicesOf(previous)) : null;

    const devices: Devices = { ...((mineSnap!.data()?.devices as Devices) ?? {}), [hash]: { fid, updatedAt: Date.now() } };
    const newest = Object.entries(devices).sort((a, b) => b[1].updatedAt - a[1].updatedAt);
    // A browser belongs to whoever signed in on it last.
    if (theirsSnap?.exists) {
      const theirs = { ...((theirsSnap.data()!.devices as Devices) ?? {}) };
      delete theirs[hash];
      tx.set(devicesOf(previous!), { devices: theirs });
    }
    for (const [stale] of newest.slice(LIMITS.pushDevices)) tx.delete(ownerOf(stale));
    tx.set(devicesOf(uid), { devices: Object.fromEntries(newest.slice(0, LIMITS.pushDevices)) });
    tx.set(ownerOf(hash), { uid });
  });
}

async function forget(uid: string, hashes: string[]) {
  if (!hashes.length) return;
  await adminDb().runTransaction(async (tx) => {
    const snapshot = await tx.get(devicesOf(uid));
    const devices = { ...((snapshot.data()?.devices as Devices) ?? {}) };
    const mine = hashes.filter((hash) => hash in devices);
    if (!mine.length) return;
    for (const hash of mine) {
      delete devices[hash];
      tx.delete(ownerOf(hash));
    }
    tx.set(devicesOf(uid), { devices });
  });
}

export const removeDevice = (uid: string, fid: string) => forget(uid, [hashOf(fid)]);

export async function removeAllDevices(uid: string) {
  const devices = ((await devicesOf(uid).get()).data()?.devices as Devices) ?? {};
  for (const hash of Object.keys(devices)) await ownerOf(hash).delete();
  await devicesOf(uid).delete();
}

const claimOf = (cid: string, mid: string) => adminDb().collection('pushSent').doc(`${cid}_${mid}`);
const ALREADY_EXISTS = 6;

/** Claims the right to announce a message once, so retries never notify twice. */
async function claim(cid: string, mid: string): Promise<boolean> {
  try {
    await claimOf(cid, mid).create({
      // For a time-to-live policy; see docs/DEPLOYMENT.md.
      expiresAt: Timestamp.fromMillis(Date.now() + 24 * 3_600_000),
    });
    return true;
  } catch (error) {
    if ((error as { code?: unknown }).code === ALREADY_EXISTS) return false;
    throw error;
  }
}

/** Gives the claim back when nothing reached anyone, so the sender's retry can try again. */
const release = (cid: string, mid: string) => claimOf(cid, mid).delete().catch(() => {});

const notDelivered = () => new ApiError(503, 'Notifications couldn’t be sent just now.', 'push_retry');

/** The browser unsubscribed or was reset, so there is nothing left to deliver to. */
const isGone = (code: string | undefined) =>
  code === 'messaging/installation-id-not-registered' || code === 'messaging/registration-token-not-registered';

export async function notifyMessage(uid: string, cid: string, mid: string): Promise<{ sent: number }> {
  const ref = conversationRef(cid);
  const [conversationSnap, messageSnap] = await adminDb().getAll(ref, ref.collection('messages').doc(mid));
  const conversation = conversationSnap!.data();
  if (!conversation?.memberIds.includes(uid)) throw forbidden();
  const message = messageSnap!.data();
  if (!message || message.senderId !== uid || message.type === 'system' || message.deletedAt) return { sent: 0 };
  if (Date.now() - message.createdAt.toMillis() > FRESH_MS) return { sent: 0 };

  const others = (conversation.memberIds as string[]).filter((id) => id !== uid);
  if (!others.length) return { sent: 0 };
  const registered = (await adminDb().getAll(...others.map(devicesOf)))
    .map((snapshot, i) => ({ uid: others[i]!, devices: (snapshot.data()?.devices as Devices) ?? {} }))
    .filter((r) => Object.keys(r.devices).length);
  if (!registered.length || !(await claim(cid, mid))) return { sent: 0 };
  try {
    return await deliver(uid, cid, conversation, message, registered);
  } catch (error) {
    // Nothing is known to have been sent: failures after sending are handled inside.
    await release(cid, mid);
    throw error;
  }
}

async function deliver(
  uid: string,
  cid: string,
  conversation: DocumentData,
  message: DocumentData,
  registered: Array<{ uid: string; devices: Devices }>,
): Promise<{ sent: number }> {
  const details = await adminDb().getAll(
    profileRef(uid),
    ...registered.flatMap((r) => {
      const user = adminDb().collection('users').doc(r.uid);
      return [user, user.collection('conversationStates').doc(cid), blockRef(r.uid, uid)];
    }),
  );
  const sender = (details[0]!.data()?.displayName as string) ?? 'Someone';
  const group = conversation.type === 'group';
  const preview = previewText(message.type, message.text, message.attachment?.name);

  const outgoing: Array<{ uid: string; hash: string; message: PushMessage }> = [];
  registered.forEach((recipient, i) => {
    const [user, state, blocked] = details.slice(1 + i * 3, 4 + i * 3);
    const prefs = state!.data() ?? {};
    if (blocked!.exists || prefs.muted || (prefs.mutedUntil ?? 0) > Date.now()) return;
    const concealed = user!.data()?.preferences?.messagePreviews === false || prefs.hidePreview === true;
    const title = concealed ? 'ChatWhisper' : group ? (conversation.name as string) : sender;
    const body = concealed ? 'You have a new message' : group ? `${sender}: ${preview}` : preview;
    for (const [hash, device] of Object.entries(recipient.devices)) {
      outgoing.push({
        uid: recipient.uid,
        hash,
        // Data only: the service worker decides whether and how to show it.
        message: {
          fid: device.fid,
          data: { title: title.slice(0, 80), body: body.slice(0, 160), conversationId: cid, recipient: recipient.uid },
          webpush: { headers: { Urgency: 'high', TTL: '86400' } },
        },
      });
    }
  });
  if (!outgoing.length) return { sent: 0 };

  const result = await getMessaging(adminApp()).sendEach(outgoing.slice(0, 500).map((o) => o.message));
  const dead = new Map<string, string[]>();
  let failed = 0;
  result.responses.forEach((response, i) => {
    if (!response.error) return;
    if (!isGone(response.error.code)) { failed += 1; return; }
    const { uid: owner, hash } = outgoing[i]!;
    dead.set(owner, [...(dead.get(owner) ?? []), hash]);
  });
  // Tidying up must not turn a delivered notification into a retry, which would repeat it.
  for (const [owner, hashes] of dead) await forget(owner, hashes).catch(() => {});
  // With some delivered, retrying would notify those people twice.
  if (failed && !result.successCount) throw notDelivered();
  return { sent: result.successCount };
}
