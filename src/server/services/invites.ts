import 'server-only';
import { createHash, randomBytes } from 'node:crypto';
import { FieldValue, Timestamp, type DocumentData } from 'firebase-admin/firestore';
import { canManageInvites } from '@/features/groups/permissions';
import { LIMITS } from '@/lib/constants';
import type { GroupInvite, InvitePreview } from '@/types/api';
import type { GroupRole } from '@/types/models';
import { ApiError, forbidden, notFound } from '../errors';
import { adminDb } from '../firebase-admin';
import { drainMirrorRepairs, syncMembership } from '../mirror';
import { blockRef, conversationRef, newMember, newReadState, profileRef, readStateRef, writeSystemMessages } from './shared';

/**
 * Invite links. The secret in a link is never stored: its hash is the record's ID,
 * so reading the database does not give anyone a working link. Records live under
 * the group (closed to every client) and disappear with it.
 */
const invitesOf = (cid: string) => conversationRef(cid).collection('invites');
const hashOf = (secret: string) => createHash('sha256').update(secret).digest('hex');

/** One answer for every reason a link does not work, so nothing can be probed. */
const unusable = () => notFound('That invite link is no longer valid.');

const isLive = (invite: DocumentData | undefined, now = Date.now()): invite is DocumentData =>
  !!invite && invite.revoked === false && invite.expiresAt.toMillis() > now
    && (invite.maxUses === null || invite.uses < invite.maxUses);

const view = (id: string, d: DocumentData): GroupInvite => ({
  id, createdBy: d.createdBy, createdAt: d.createdAt.toMillis(), expiresAt: d.expiresAt.toMillis(),
  maxUses: d.maxUses, uses: d.uses,
});

async function requireManager(uid: string, cid: string) {
  const ref = conversationRef(cid);
  const [conversation, member] = await adminDb().getAll(ref, ref.collection('members').doc(uid));
  const role = member!.data()?.role as GroupRole | undefined;
  if (conversation!.data()?.type !== 'group' || !role) throw notFound('Group not found.');
  if (!canManageInvites(role)) throw forbidden('Only owners and admins can manage invite links.');
}

export async function listInvites(uid: string, cid: string): Promise<{ invites: GroupInvite[] }> {
  await requireManager(uid, cid);
  const found = await invitesOf(cid).where('revoked', '==', false).limit(50).get();
  return {
    invites: found.docs.filter((d) => isLive(d.data()))
      .map((d) => view(d.id, d.data()!))
      .sort((a, b) => b.createdAt - a.createdAt),
  };
}

export async function createInvite(uid: string, cid: string, input: { days: number; maxUses: number | null }) {
  await requireManager(uid, cid);
  const { invites } = await listInvites(uid, cid);
  if (invites.length >= LIMITS.activeInvites) {
    throw new ApiError(409, `A group can have ${LIMITS.activeInvites} active links. Revoke one first.`, 'too_many_invites');
  }
  const secret = randomBytes(32).toString('base64url');
  const ref = invitesOf(cid).doc(hashOf(secret));
  const now = Date.now();
  const record = {
    createdBy: uid,
    createdAt: Timestamp.fromMillis(now),
    expiresAt: Timestamp.fromMillis(now + input.days * 86_400_000),
    maxUses: input.maxUses,
    uses: 0,
    revoked: false,
  };
  await ref.create(record);
  return { code: `${cid}.${secret}`, invite: view(ref.id, record) };
}

export async function revokeInvite(uid: string, cid: string, inviteId: string) {
  await requireManager(uid, cid);
  const ref = invitesOf(cid).doc(inviteId);
  if (!(await ref.get()).exists) throw notFound('That link no longer exists.');
  await ref.update({ revoked: true });
}

const split = (code: string) => {
  const [cid, secret] = code.split('.') as [string, string];
  return { cid, inviteId: hashOf(secret) };
};

/**
 * Checks a link for one person. A link stops working when it expires, is used up
 * or revoked, when its creator is no longer an owner or admin, for anyone who was
 * removed from the group, and between people who have blocked each other.
 */
async function examine(uid: string, code: string, tx: FirebaseFirestore.Transaction) {
  const { cid, inviteId } = split(code);
  const ref = conversationRef(cid);
  const [conversationSnap, inviteSnap, memberSnap, removedSnap] = await tx.getAll(
    ref, invitesOf(cid).doc(inviteId), ref.collection('members').doc(uid), ref.collection('removed').doc(uid),
  );
  const conversation = conversationSnap!.data();
  if (!conversation || conversation.type !== 'group' || !conversation.memberIds.length) throw unusable();
  // Existing members may always be told which group their link points to.
  if (memberSnap!.exists) return { cid, ref, conversation, member: true as const };

  const invite = inviteSnap!.data();
  if (!isLive(invite) || removedSnap!.exists) throw unusable();
  const owners = await tx.get(ref.collection('members').where('role', '==', 'owner').limit(1));
  const people = [...new Set([invite.createdBy as string, ...owners.docs.map((d) => d.id)])];
  const [creator, ...blocks] = await tx.getAll(
    ref.collection('members').doc(invite.createdBy),
    ...people.flatMap((id) => [blockRef(uid, id), blockRef(id, uid)]),
  );
  const creatorRole = creator!.data()?.role as GroupRole | undefined;
  if (!creatorRole || !canManageInvites(creatorRole) || blocks.some((b) => b!.exists)) throw unusable();
  return { cid, ref, conversation, member: false as const, inviteRef: inviteSnap!.ref };
}

export async function previewInvite(uid: string, code: string): Promise<InvitePreview> {
  return adminDb().runTransaction(async (tx) => {
    const found = await examine(uid, code, tx);
    return {
      name: found.conversation.name as string,
      description: found.conversation.description as string,
      avatarUrl: (found.conversation.avatarUrl as string | null) ?? null,
      memberCount: (found.conversation.memberIds as string[]).length,
      conversationId: found.member ? found.cid : null,
    };
  });
}

export async function joinByInvite(uid: string, code: string) {
  const name = ((await profileRef(uid).get()).data()?.displayName as string) ?? 'Someone';
  const joined = await adminDb().runTransaction(async (tx) => {
    const found = await examine(uid, code, tx);
    if (found.member) return { cid: found.cid, before: null, after: null };
    const before = found.conversation.memberIds as string[];
    if (before.length >= LIMITS.groupMembers) {
      throw new ApiError(409, 'This group is full.', 'group_full');
    }
    const after = [...before, uid];
    const summary = writeSystemMessages(tx, found.ref, uid, [
      { event: 'member_joined', targetId: uid, summary: `${name} joined with an invite link` },
    ]);
    tx.update(found.ref, { memberIds: after, ...summary });
    tx.set(found.ref.collection('members').doc(uid), newMember(uid, 'member'));
    tx.set(readStateRef(uid, found.cid), newReadState(((found.conversation.messageCount as number) ?? 0) + 1));
    tx.update(found.inviteRef, { uses: FieldValue.increment(1) });
    return { cid: found.cid, before, after };
  });
  if (joined.before && joined.after) await syncMembership(joined.cid, joined.before, joined.after);
  await drainMirrorRepairs();
  return { conversationId: joined.cid };
}
