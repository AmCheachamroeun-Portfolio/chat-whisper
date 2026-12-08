import 'server-only';
import { FieldValue, Timestamp, type DocumentData, type DocumentReference, type Transaction } from 'firebase-admin/firestore';
import type { NotificationType, SystemEvent, GroupRole } from '@/types/models';
import { notFound } from '../errors';
import { adminDb } from '../firebase-admin';

export const conversationRef = (cid: string) => adminDb().collection('conversations').doc(cid);
export const profileRef = (uid: string) => adminDb().collection('publicProfiles').doc(uid);
/**
 * The caller's display name. An account without a profile has no username others
 * could recognise or look up, so it may not put itself into a group.
 */
export async function ownName(uid: string): Promise<string> {
  const profile = (await profileRef(uid).get()).data();
  if (!profile) throw notFound('Finish setting up your profile first.');
  return profile.displayName as string;
}
/** The private account record, which holds the privacy preferences. */
export const userRef = (uid: string) => adminDb().collection('users').doc(uid);
export const contactRef = (owner: string, contact: string) =>
  adminDb().collection('users').doc(owner).collection('contacts').doc(contact);

/**
 * Whether `target` has asked to be reached only by their contacts and `actor`
 * is not one. Pass the two snapshots read in the caller's transaction.
 */
export const requiresRequest = (account: DocumentData | undefined, actorIsContact: boolean) =>
  account?.preferences?.whoCanMessage === 'contacts' && !actorIsContact;
export const blockRef = (blocker: string, blocked: string) =>
  adminDb().collection('users').doc(blocker).collection('blockedUsers').doc(blocked);

/** A person's private place in one conversation; see `users/{uid}/readStates` in the rules. */
export const readStateRef = (uid: string, cid: string) =>
  adminDb().collection('users').doc(uid).collection('readStates').doc(cid);

export const newReadState = (readCount = 0) => ({ readCount, lastReadAt: Timestamp.fromMillis(0) });

/** Read positions are not stored here: every member can read this document. */
export const newMember = (uid: string, role: GroupRole) => ({
  uid,
  role,
  joinedAt: Timestamp.now(),
  lastSentAt: Timestamp.fromMillis(0),
});

export const newConversation = (fields: {
  type: 'direct' | 'group' | 'saved';
  memberIds: string[];
  createdBy: string;
  name?: string;
  description?: string;
}) => ({
  type: fields.type,
  memberIds: fields.memberIds,
  participants: fields.type === 'direct' ? fields.memberIds : [],
  createdBy: fields.createdBy,
  name: fields.name ?? '',
  description: fields.description ?? '',
  avatarUrl: null,
  avatarMediaId: null,
  locked: false,
  pins: [],
  messageCount: 0,
  lastMessage: null,
  lastActivityAt: FieldValue.serverTimestamp(),
  createdAt: FieldValue.serverTimestamp(),
});

/**
 * Writes group system messages and returns the matching conversation summary patch.
 * Call after all transaction reads.
 */
export function writeSystemMessages(
  tx: Transaction,
  ref: DocumentReference,
  actorId: string,
  events: Array<{ event: SystemEvent; targetId?: string; summary: string }>,
) {
  let last = null;
  for (const [index, e] of events.entries()) {
    const message = ref.collection('messages').doc();
    tx.create(message, {
      senderId: actorId,
      type: 'system',
      text: e.summary,
      // Offset keeps several events from one request in a stable order.
      createdAt: Timestamp.fromMillis(Date.now() + index),
      editedAt: null, deletedAt: null, replyTo: null, forwarded: false, attachment: null, reactions: {},
      system: { event: e.event, targetId: e.targetId ?? null },
    });
    last = { id: message.id, senderId: actorId, type: 'system', text: e.summary };
  }
  return {
    lastMessage: last,
    messageCount: FieldValue.increment(events.length),
    lastActivityAt: FieldValue.serverTimestamp(),
  };
}

export const noticeRef = (uid: string, id: string) => adminDb().collection('users').doc(uid).collection('notifications').doc(id);

/**
 * Adds an in-app notification. With an `id`, asking again replaces the earlier one instead of
 * stacking a second, which is how one person's contact request never shows twice.
 */
export function notify(
  tx: Transaction,
  uid: string,
  data: { type: NotificationType; conversationId: string; conversationName: string; actorId: string },
  id?: string,
) {
  const record = { ...data, read: false, createdAt: FieldValue.serverTimestamp() };
  if (id) tx.set(noticeRef(uid, id), record);
  else tx.create(adminDb().collection('users').doc(uid).collection('notifications').doc(), record);
}

/**
 * Moves a sender's read position past messages the server wrote on their behalf,
 * but only if nothing older was still unread. Call after all transaction reads.
 * `legacyMember` covers people whose position has not moved out of the member
 * document yet (see `features/conversations/workspace.ts`).
 */
export function advanceIfCaughtUp(
  tx: Transaction,
  readRef: DocumentReference,
  readState: DocumentData | undefined,
  legacyMember: DocumentData | undefined,
  countBefore: number,
  added: number,
) {
  const position = readState?.readCount ?? legacyMember?.readCount;
  if (typeof position !== 'number' || position < countBefore) return;
  tx.set(readRef, { readCount: countBefore + added, lastReadAt: FieldValue.serverTimestamp() });
}
