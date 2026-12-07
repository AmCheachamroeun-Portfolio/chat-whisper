import 'server-only';
import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import type { z } from 'zod';
import {
  canAddMembers, canChangePermissions, canEditGroup, canRemoveMember, canSetRole, canTransferOwnership,
} from '@/features/groups/permissions';
import { LIMITS } from '@/lib/constants';
import type { createGroupSchema, GroupAction } from '@/lib/validation/schemas';
import type { GroupRole } from '@/types/models';
import { ApiError, forbidden, notFound } from '../errors';
import { adminDb } from '../firebase-admin';
import { drainMirrorRepairs, queueMirrorRepair, syncMembership } from '../mirror';
import { avatarUrlFor, releaseConversationMedia, releaseMedia } from './media';
import {
  advanceIfCaughtUp, blockRef, contactRef, conversationRef, newConversation, newMember, newReadState, notify, ownName,
  profileRef, readStateRef, requiresRequest, userRef, writeSystemMessages,
} from './shared';

/**
 * Every invitee must exist, neither side may have blocked the other, and someone
 * who only accepts new chats from contacts must have added the person inviting.
 * An invite link stays available for them, because using it is their own choice.
 */
async function resolveInvitees(actor: string, ids: string[]) {
  const unique = [...new Set(ids)].filter((id) => id !== actor);
  if (!unique.length) return [];
  const snapshots = await adminDb().getAll(
    ...unique.flatMap((id) => [profileRef(id), blockRef(actor, id), blockRef(id, actor), userRef(id), contactRef(id, actor)]),
  );
  return unique.map((id, i) => {
    const [profile, mine, theirs, account, contact] = snapshots.slice(i * 5, i * 5 + 5);
    if (!profile!.exists || mine!.exists || theirs!.exists) {
      throw forbidden("One of those people can't be added.");
    }
    const name = profile!.data()!.displayName as string;
    if (requiresRequest(account!.data(), contact!.exists)) {
      throw forbidden(`${name} only lets contacts add them. Send them an invite link instead.`);
    }
    return { uid: id, name };
  });
}

const nameOf = async (uid: string) => ((await profileRef(uid).get()).data()?.displayName as string) ?? 'Someone';

export async function createGroup(uid: string, input: z.output<typeof createGroupSchema>) {
  const invitees = await resolveInvitees(uid, input.memberIds);
  if (!invitees.length) throw new ApiError(400, 'Add at least one other person.', 'invalid');
  const actorName = await ownName(uid);
  const ref = adminDb().collection('conversations').doc();
  const memberIds = [uid, ...invitees.map((i) => i.uid)];

  await adminDb().runTransaction(async (tx) => {
    const summary = writeSystemMessages(tx, ref, uid, [
      { event: 'group_created', summary: `${actorName} created the group` },
    ]);
    tx.create(ref, {
      ...newConversation({ type: 'group', memberIds, createdBy: uid, name: input.name, description: input.description }),
      ...summary,
      messageCount: 1,
    });
    tx.create(ref.collection('members').doc(uid), newMember(uid, 'owner'));
    tx.create(readStateRef(uid, ref.id), newReadState(1));
    for (const { uid: id } of invitees) {
      tx.create(ref.collection('members').doc(id), newMember(id, 'member'));
      tx.create(readStateRef(id, ref.id), newReadState(0));
      notify(tx, id, { type: 'group_added', conversationId: ref.id, conversationName: input.name, actorId: uid });
    }
  });
  await syncMembership(ref.id, [], memberIds);
  return { conversationId: ref.id };
}

export async function groupAction(uid: string, cid: string, action: GroupAction) {
  const ref = conversationRef(cid);
  const members = ref.collection('members');
  const actorName = await nameOf(uid);
  const invitees = action.action === 'addMembers' ? await resolveInvitees(uid, action.memberIds) : [];
  const targetId = 'memberId' in action ? action.memberId : null;
  const targetName = targetId ? await nameOf(targetId) : '';
  const avatarUrl =
    action.action === 'update' && action.avatarMediaId
      ? await avatarUrlFor(uid, action.avatarMediaId, 'groupAvatar', cid)
      : null;

  const result = await adminDb().runTransaction(async (tx) => {
    const [conversationSnap, actorSnap, actorRead] = await tx.getAll(ref, members.doc(uid), readStateRef(uid, cid));
    const conversation = conversationSnap!.data();
    const actorRole = actorSnap!.data()?.role as GroupRole | undefined;
    if (!conversation || conversation.type !== 'group' || !actorRole) throw notFound('Group not found.');
    const before: string[] = conversation.memberIds;
    const group = { conversationId: cid, conversationName: conversation.name as string, actorId: uid };

    const targetSnap = targetId ? await tx.get(members.doc(targetId)) : null;
    const targetRole = targetSnap?.data()?.role as GroupRole | undefined;
    if (targetId && !targetRole) throw notFound('That person is not in the group.');

    // Someone who had read everything has also "read" the notices their own action writes.
    const seenByActor = (count: number) =>
      advanceIfCaughtUp(
        tx, readStateRef(uid, cid), actorRead!.data(), actorSnap!.data(), conversation.messageCount as number, count,
      );

    // Remembered so an invite link cannot undo a removal. Server-only.
    const removed = (id: string) => ref.collection('removed').doc(id);

    const removeUser = (id: string) => {
      tx.delete(members.doc(id));
      tx.delete(readStateRef(id, cid));
      tx.delete(ref.collection('receipts').doc(id));
      tx.delete(adminDb().collection('users').doc(id).collection('conversationStates').doc(cid));
    };

    switch (action.action) {
      case 'update': {
        if (!canEditGroup(actorRole, conversation.permissions)) throw forbidden();
        const patch: Record<string, unknown> = {};
        if (action.name !== undefined) patch.name = action.name;
        if (action.description !== undefined) patch.description = action.description;
        if (action.avatarMediaId !== undefined) {
          patch.avatarMediaId = action.avatarMediaId;
          patch.avatarUrl = avatarUrl;
        }
        const summary = writeSystemMessages(tx, ref, uid, [
          { event: 'group_updated', summary: `${actorName} updated the group` },
        ]);
        tx.update(ref, { ...patch, ...summary });
        seenByActor(1);
        const replaced = action.avatarMediaId !== undefined && conversation.avatarMediaId !== action.avatarMediaId;
        return { before, after: before, release: replaced ? (conversation.avatarMediaId as string | null) : null };
      }
      case 'addMembers': {
        if (!canAddMembers(actorRole, conversation.permissions)) throw forbidden();
        // Only an owner or admin may bring back someone who was removed.
        if (actorRole === 'member') {
          const marks = invitees.length ? await tx.getAll(...invitees.map((i) => removed(i.uid))) : [];
          if (marks.some((mark) => mark.exists)) throw forbidden('Only an admin can add back someone who was removed.');
        }
        const added = invitees.filter((i) => !before.includes(i.uid));
        if (!added.length) return { before, after: before };
        // Read again here: someone may have blocked the other since the first check.
        const blocks = await tx.getAll(...added.flatMap((i) => [blockRef(uid, i.uid), blockRef(i.uid, uid)]));
        if (blocks.some((b) => b.exists)) throw forbidden("One of those people can't be added.");
        const after = [...before, ...added.map((i) => i.uid)];
        if (after.length > LIMITS.groupMembers) {
          throw new ApiError(400, `Groups are limited to ${LIMITS.groupMembers} people.`, 'invalid');
        }
        const summary = writeSystemMessages(tx, ref, uid, added.map((i) => ({
          event: 'member_added' as const, targetId: i.uid, summary: `${actorName} added ${i.name}`,
        })));
        tx.update(ref, { memberIds: after, ...summary });
        seenByActor(added.length);
        for (const i of added) {
          tx.set(members.doc(i.uid), newMember(i.uid, 'member'));
          tx.delete(removed(i.uid));
          // New members start at the end: earlier messages are not "unread" for them.
          tx.set(readStateRef(i.uid, cid), newReadState((conversation.messageCount as number) ?? 0));
          notify(tx, i.uid, { type: 'group_added', ...group });
        }
        return { before, after };
      }
      case 'removeMember': {
        if (targetId === uid || !canRemoveMember(actorRole, targetRole!)) throw forbidden();
        const after = before.filter((id) => id !== targetId);
        const summary = writeSystemMessages(tx, ref, uid, [
          { event: 'member_removed', targetId: targetId!, summary: `${actorName} removed ${targetName}` },
        ]);
        tx.update(ref, { memberIds: after, ...summary });
        removeUser(targetId!);
        queueMirrorRepair(tx, cid, before);
        tx.set(removed(targetId!), { removedBy: uid, removedAt: Timestamp.now() });
        seenByActor(1);
        notify(tx, targetId!, { type: 'group_removed', ...group });
        return { before, after };
      }
      case 'setRole': {
        if (!canSetRole(actorRole, targetRole!)) throw forbidden();
        if (targetRole === action.role) return { before, after: before };
        const event = action.role === 'admin' ? 'role_admin' : 'role_member';
        const summary = writeSystemMessages(tx, ref, uid, [{
          event, targetId: targetId!,
          summary: action.role === 'admin' ? `${targetName} is now an admin` : `${targetName} is no longer an admin`,
        }]);
        tx.update(members.doc(targetId!), { role: action.role });
        tx.update(ref, summary);
        seenByActor(1);
        notify(tx, targetId!, { type: 'role_changed', ...group });
        return { before, after: before };
      }
      case 'transfer': {
        if (!canTransferOwnership(actorRole, targetRole!)) throw forbidden();
        const summary = writeSystemMessages(tx, ref, uid, [
          { event: 'ownership_transferred', targetId: targetId!, summary: `${targetName} now owns the group` },
        ]);
        tx.update(members.doc(targetId!), { role: 'owner' });
        tx.update(members.doc(uid), { role: 'admin' });
        tx.update(ref, summary);
        seenByActor(1);
        notify(tx, targetId!, { type: 'ownership', ...group });
        return { before, after: before };
      }
      case 'permissions': {
        if (!canChangePermissions(actorRole)) throw forbidden('Only the owner can change group permissions.');
        const summary = writeSystemMessages(tx, ref, uid, [
          { event: 'group_updated', summary: `${actorName} changed the group permissions` },
        ]);
        tx.update(ref, { permissions: action.permissions, ...summary });
        seenByActor(1);
        return { before, after: before };
      }
      case 'leave': {
        const after = before.filter((id) => id !== uid);
        if (actorRole === 'owner' && after.length) {
          throw new ApiError(409, 'Transfer ownership before leaving.', 'owner_must_transfer');
        }
        removeUser(uid);
        queueMirrorRepair(tx, cid, before);
        if (!after.length) {
          // Empty member list immediately revokes access; history is purged below.
          tx.update(ref, { memberIds: [] });
          return { before, after, purge: true };
        }
        const summary = writeSystemMessages(tx, ref, uid, [
          { event: 'member_left', summary: `${actorName} left the group` },
        ]);
        tx.update(ref, { memberIds: FieldValue.arrayRemove(uid), ...summary });
        return { before, after };
      }
    }
  });

  // Renames and role changes leave membership alone, so there is nothing to mirror.
  if (result.before.join() !== result.after.join()) await syncMembership(cid, result.before, result.after);
  await drainMirrorRepairs();
  if ('release' in result && result.release) await releaseMedia(result.release);
  if ('purge' in result && result.purge) {
    await releaseConversationMedia(cid);
    await adminDb().recursiveDelete(ref);
  }
}
