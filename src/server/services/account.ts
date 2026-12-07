import 'server-only';
import { FieldValue } from 'firebase-admin/firestore';
import { successor } from '@/features/groups/permissions';
import { adminAuth, adminDb, adminRtdb } from '../firebase-admin';
import { drainMirrorRepairs, queueMirrorRepair, syncMembership, withRetry } from '../mirror';
import { releaseConversationMedia, releaseMedia } from './media';
import { removeAllDevices } from './push';
import { deleteReportsBy } from './reports';
import { deleteRequestsBetween, deleteRequestsOf } from './requests';
import { blockRef, conversationRef, profileRef, writeSystemMessages } from './shared';

export async function setBlocked(uid: string, otherId: string, blocked: boolean, directCid: string) {
  const ref = conversationRef(directCid);
  await adminDb().runTransaction(async (tx) => {
    const [conversation, reverse, otherProfile] = await tx.getAll(ref, blockRef(otherId, uid), profileRef(otherId));
    if (blocked) {
      tx.set(blockRef(uid, otherId), { createdAt: FieldValue.serverTimestamp() });
      tx.delete(adminDb().collection('users').doc(uid).collection('contacts').doc(otherId));
      deleteRequestsBetween(tx, uid, otherId);
    } else {
      tx.delete(blockRef(uid, otherId));
    }
    if (conversation!.exists) {
      // Stays locked while either side blocks, or if the other account is gone.
      tx.update(ref, { locked: blocked || reverse!.exists || !otherProfile!.exists });
    }
  });
  // If this still fails the request errors, so the person knows to try again.
  await withRetry(() => adminRtdb().ref(`blocks/${uid}/${otherId}`).set(blocked ? true : null));
}

/**
 * Revokes every refresh token for the account. Other devices cannot renew their
 * session after this; a token they already hold stays valid for up to an hour.
 * Firebase offers no way to end one particular device's session.
 */
export async function signOutEverywhere(uid: string) {
  await removeAllDevices(uid);
  await adminAuth().revokeRefreshTokens(uid);
}

/** Removes a person from every conversation, then deletes their data and sign-in. Safe to retry. */
export async function deleteAccount(uid: string) {
  const db = adminDb();
  const profile = (await profileRef(uid).get()).data();
  const displayName: string = profile?.displayName ?? 'Someone';

  for (;;) {
    const page = await db.collection('conversations').where('memberIds', 'array-contains', uid)
      .orderBy('lastActivityAt', 'desc').limit(25).get();
    if (page.empty) break;
    for (const doc of page.docs) {
      const ref = doc.ref;
      const result = await db.runTransaction(async (tx) => {
        const current = (await tx.get(ref)).data();
        if (!current?.memberIds.includes(uid)) return null;
        const before: string[] = current.memberIds;
        const after = before.filter((id) => id !== uid);
        const memberDocs = await tx.get(ref.collection('members'));
        tx.delete(ref.collection('members').doc(uid));
        tx.delete(ref.collection('receipts').doc(uid));
        queueMirrorRepair(tx, ref.id, before);
        if (!after.length) {
          tx.update(ref, { memberIds: [] });
          return { before, after, purge: true };
        }
        if (current.type === 'direct') {
          tx.update(ref, { memberIds: after, locked: true });
          return { before, after, purge: false };
        }
        const members = memberDocs.docs.map((d) => ({
          uid: d.id, role: d.data().role, joinedAt: d.data().joinedAt.toMillis(),
        }));
        const summary = writeSystemMessages(tx, ref, uid, [
          { event: 'member_left', summary: `${displayName} left the group` },
        ]);
        if (members.find((m) => m.uid === uid)?.role === 'owner') {
          const heir = successor(members, uid);
          if (heir) tx.update(ref.collection('members').doc(heir.uid), { role: 'owner' });
        }
        tx.update(ref, { memberIds: after, ...summary });
        return { before, after, purge: false };
      });
      if (!result) continue;
      await syncMembership(ref.id, result.before, result.after);
      if (result.purge) {
        await releaseConversationMedia(ref.id);
        await db.recursiveDelete(ref);
      }
    }
  }

  await deleteRequestsOf(uid);
  await deleteReportsBy(uid);
  if (profile?.avatarMediaId) await releaseMedia(profile.avatarMediaId);
  await removeAllDevices(uid);
  await db.collection('profileDetails').doc(uid).delete();
  await db.recursiveDelete(db.collection('users').doc(uid));
  if (profile) await db.collection('usernames').doc(profile.username).delete();
  await profileRef(uid).delete();
  await adminRtdb().ref().update({
    [`status/${uid}`]: null, [`prefs/${uid}`]: null, [`blocks/${uid}`]: null, [`access/${uid}`]: null,
  });
  await drainMirrorRepairs();
  await adminAuth().deleteUser(uid);
}
