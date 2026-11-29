/** All Firestore reads and writes for conversations and messages. */
import {
  collection, deleteField, doc, getDocFromServer, increment, serverTimestamp,
  setDoc, Timestamp, updateDoc, writeBatch, type DocumentSnapshot,
} from 'firebase/firestore';
import { firebase } from '@/lib/firebase/client';
import type { OutboxItem } from '@/lib/indexeddb/db';
import type { Conversation, ConversationState, Member, Message } from '@/types/models';
import { previewText } from './model';

const millis = (value: unknown): number => (value instanceof Timestamp ? value.toMillis() : 0);

export const conversationsCol = () => collection(firebase().db, 'conversations');
export const conversationDoc = (cid: string) => doc(firebase().db, 'conversations', cid);
export const messagesCol = (cid: string) => collection(firebase().db, 'conversations', cid, 'messages');
export const membersCol = (cid: string) => collection(firebase().db, 'conversations', cid, 'members');
export const newMessageId = (cid: string) => doc(messagesCol(cid)).id;

export function toConversation(snapshot: DocumentSnapshot): Conversation {
  const d = snapshot.data({ serverTimestamps: 'estimate' })!;
  return {
    id: snapshot.id, type: d.type, memberIds: d.memberIds ?? [], participants: d.participants ?? [],
    locked: !!d.locked, name: d.name ?? '', description: d.description ?? '', avatarUrl: d.avatarUrl ?? null,
    createdBy: d.createdBy, lastActivityAt: millis(d.lastActivityAt), messageCount: d.messageCount ?? 0,
    lastMessage: d.lastMessage ?? null, hasPendingWrites: snapshot.metadata.hasPendingWrites,
  };
}

export function toMessage(snapshot: DocumentSnapshot): Message {
  const d = snapshot.data({ serverTimestamps: 'estimate' })!;
  return {
    id: snapshot.id, senderId: d.senderId, type: d.type, text: d.text ?? '', createdAt: millis(d.createdAt),
    editedAt: d.editedAt ? millis(d.editedAt) : null, deletedAt: d.deletedAt ? millis(d.deletedAt) : null,
    replyTo: d.replyTo ?? null, forwarded: !!d.forwarded, attachment: d.attachment ?? null,
    reactions: d.reactions ?? {}, system: d.system ?? null, pending: snapshot.metadata.hasPendingWrites,
  };
}

export function toMember(snapshot: DocumentSnapshot): Member {
  const d = snapshot.data({ serverTimestamps: 'estimate' })!;
  return {
    uid: snapshot.id, role: d.role, joinedAt: millis(d.joinedAt),
    readCount: d.readCount ?? 0, lastReadAt: millis(d.lastReadAt),
  };
}

/** One atomic batch: message, conversation summary and the sender's position (3 writes). */
export function commitMessage(uid: string, item: OutboxItem, caughtUp: boolean): Promise<void> {
  const batch = writeBatch(firebase().db);
  batch.set(doc(messagesCol(item.conversationId), item.id), {
    senderId: uid, type: item.type, text: item.text, createdAt: serverTimestamp(),
    editedAt: null, deletedAt: null, replyTo: item.replyTo, forwarded: false,
    attachment: item.attachment, reactions: {},
  });
  batch.update(conversationDoc(item.conversationId), {
    lastMessage: {
      id: item.id, senderId: uid, type: item.type,
      text: previewText(item.type, item.text, item.attachment?.name),
    },
    lastActivityAt: serverTimestamp(),
    messageCount: increment(1),
  });
  batch.update(doc(membersCol(item.conversationId), uid), {
    lastSentAt: serverTimestamp(),
    lastReadAt: serverTimestamp(),
    ...(caughtUp ? { readCount: increment(1) } : {}),
  });
  return batch.commit();
}

export async function messageExists(cid: string, mid: string): Promise<boolean> {
  try {
    return (await getDocFromServer(doc(messagesCol(cid), mid))).exists();
  } catch {
    return false;
  }
}

export function editMessage(conversation: Conversation, message: Message, text: string) {
  const batch = writeBatch(firebase().db);
  batch.update(doc(messagesCol(conversation.id), message.id), { text, editedAt: serverTimestamp() });
  if (conversation.lastMessage?.id === message.id) {
    batch.update(conversationDoc(conversation.id), {
      lastMessage: { ...conversation.lastMessage, text: previewText(message.type, text, message.attachment?.name) },
    });
  }
  return batch.commit();
}

export const setReaction = (cid: string, mid: string, uid: string, emoji: string | null) =>
  updateDoc(doc(messagesCol(cid), mid), { [`reactions.${uid}`]: emoji ?? deleteField() });

export const markRead = (cid: string, uid: string, readCount: number) =>
  updateDoc(doc(membersCol(cid), uid), { readCount, lastReadAt: serverTimestamp() });

export const setConversationState = (uid: string, cid: string, patch: Partial<ConversationState>) =>
  setDoc(doc(firebase().db, 'users', uid, 'conversationStates', cid), patch, { merge: true });
