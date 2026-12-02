import 'server-only';
import { FieldValue, Timestamp, type DocumentData, type DocumentReference, type Transaction } from 'firebase-admin/firestore';
import type { NotificationType, SystemEvent, GroupRole } from '@/types/models';
import { adminDb } from '../firebase-admin';

export const conversationRef = (cid: string) => adminDb().collection('conversations').doc(cid);
export const profileRef = (uid: string) => adminDb().collection('publicProfiles').doc(uid);
export const blockRef = (blocker: string, blocked: string) =>
  adminDb().collection('users').doc(blocker).collection('blockedUsers').doc(blocked);

export const newMember = (uid: string, role: GroupRole, readCount = 0) => ({
  uid,
  role,
  joinedAt: Timestamp.now(),
  readCount,
  lastReadAt: Timestamp.fromMillis(0),
  lastSentAt: Timestamp.fromMillis(0),
});

export const newConversation = (fields: {
  type: 'direct' | 'group';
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

export function notify(
  tx: Transaction,
  uid: string,
  data: { type: NotificationType; conversationId: string; conversationName: string; actorId: string },
) {
  tx.create(adminDb().collection('users').doc(uid).collection('notifications').doc(), {
    ...data,
    read: false,
    createdAt: FieldValue.serverTimestamp(),
  });
}

/**
 * Moves a sender's read position past messages the server wrote on their behalf,
 * but only if nothing older was still unread. Call after all transaction reads.
 */
export function advanceIfCaughtUp(
  tx: Transaction,
  memberRef: DocumentReference,
  member: DocumentData | undefined,
  countBefore: number,
  added: number,
) {
  if (!member || (member.readCount ?? 0) < countBefore) return;
  tx.update(memberRef, { readCount: countBefore + added, lastReadAt: FieldValue.serverTimestamp() });
}
