/** All Firestore reads and writes for conversations and messages. */
import {
  arrayUnion, collection, deleteField, doc, getDoc, getDocFromServer, getDocsFromCache, increment, serverTimestamp,
  setDoc, Timestamp, updateDoc, writeBatch, type DocumentSnapshot,
} from 'firebase/firestore';
import { useSession } from '@/features/auth/session';
import { announceMessage } from '@/features/notifications/push';
import { firebase } from '@/lib/firebase/client';
import type { OutboxItem } from '@/lib/indexeddb/db';
import type { Conversation, ConversationState, Member, Message, PinRef, Receipt, ReplyRef } from '@/types/models';
import { replyRefFor } from './composer-driver';
import { storedPreview } from './model';

const millis = (value: unknown): number => (value instanceof Timestamp ? value.toMillis() : 0);

export const conversationsCol = () => collection(firebase().db, 'conversations');
export const conversationDoc = (cid: string) => doc(firebase().db, 'conversations', cid);
export const messagesCol = (cid: string) => collection(firebase().db, 'conversations', cid, 'messages');
export const membersCol = (cid: string) => collection(firebase().db, 'conversations', cid, 'members');
export const receiptsCol = (cid: string) => collection(firebase().db, 'conversations', cid, 'receipts');
export const readStatesCol = (uid: string) => collection(firebase().db, 'users', uid, 'readStates');
export const newMessageId = (cid: string) => doc(messagesCol(cid)).id;

function toPins(value: unknown): PinRef[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((p) => (p && typeof p.messageId === 'string'
    ? [{ messageId: p.messageId, pinnedBy: String(p.pinnedBy ?? ''), pinnedAt: millis(p.pinnedAt) }]
    : []));
}

export function toConversation(snapshot: DocumentSnapshot): Conversation {
  const d = snapshot.data({ serverTimestamps: 'estimate' })!;
  return {
    id: snapshot.id, type: d.type, memberIds: d.memberIds ?? [], participants: d.participants ?? [],
    locked: !!d.locked, pins: toPins(d.pins), name: d.name ?? '', description: d.description ?? '', avatarUrl: d.avatarUrl ?? null,
    ...(d.permissions ? { permissions: d.permissions } : {}),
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

/** Messages this device already holds. Never reads from the server. */
export const cachedMessages = (cid: string) => getDocsFromCache(messagesCol(cid)).then((s) => s.docs.map(toMessage));

export function toMember(snapshot: DocumentSnapshot): Member {
  const d = snapshot.data({ serverTimestamps: 'estimate' })!;
  return { uid: snapshot.id, role: d.role, joinedAt: millis(d.joinedAt) };
}

export function toReceipt(snapshot: DocumentSnapshot): Receipt {
  return { uid: snapshot.id, lastReadAt: millis(snapshot.data({ serverTimestamps: 'estimate' })?.lastReadAt) };
}

const sharesReceipts = () => useSession.getState().preferences.readReceipts !== false;

/**
 * Tells the others in a conversation that you have read it, but only if you chose to.
 * The database rules refuse the write otherwise; this only avoids a pointless attempt.
 * A failure is harmless: the next read position change tries again.
 */
export function shareReceipt(cid: string, uid: string): Promise<void> {
  if (!sharesReceipts()) return Promise.resolve();
  return setDoc(doc(receiptsCol(cid), uid), { lastReadAt: serverTimestamp() }).catch(() => {});
}

/**
 * One atomic batch: message, conversation summary, the sender's send time and, when
 * known, their own read position (4 writes). `caughtUp` is undefined while the
 * position has not loaded; the message is then sent without touching it.
 */
export async function commitMessage(uid: string, item: OutboxItem, caughtUp: boolean | undefined): Promise<void> {
  const batch = writeBatch(firebase().db);
  batch.set(doc(messagesCol(item.conversationId), item.id), {
    senderId: uid, type: item.type, text: item.text, createdAt: serverTimestamp(),
    editedAt: null, deletedAt: null, replyTo: item.replyTo, forwarded: false,
    attachment: item.attachment, reactions: {},
  });
  batch.update(conversationDoc(item.conversationId), {
    lastMessage: {
      id: item.id, senderId: uid, type: item.type,
      text: storedPreview(item.type, item.text, item.attachment?.name),
    },
    lastActivityAt: serverTimestamp(),
    messageCount: increment(1),
  });
  batch.update(doc(membersCol(item.conversationId), uid), { lastSentAt: serverTimestamp() });
  if (caughtUp !== undefined) {
    batch.set(
      doc(readStatesCol(uid), item.conversationId),
      { lastReadAt: serverTimestamp(), ...(caughtUp ? { readCount: increment(1) } : {}) },
      { merge: true },
    );
  }
  await batch.commit();
  // Sending something means you have read everything before it.
  void shareReceipt(item.conversationId, uid);
  announceMessage(item.conversationId, item.id);
}

export async function messageExists(cid: string, mid: string): Promise<boolean> {
  try {
    return (await getDocFromServer(doc(messagesCol(cid), mid))).exists();
  } catch {
    return false;
  }
}

/** A fresh quotation of a message as the server holds it now, or null if it can't be read. */
export async function currentQuote(cid: string, mid: string): Promise<ReplyRef | null> {
  try {
    const snapshot = await getDocFromServer(doc(messagesCol(cid), mid));
    return snapshot.exists() ? replyRefFor(toMessage(snapshot)) : null;
  } catch {
    return null;
  }
}

type WriteListener = (cid: string, mid: string) => void;
const writeListeners = new Set<WriteListener>();

/** Lets an open chat re-read a message it changed that no live listener covers. */
export function onMessageWritten(listener: WriteListener) {
  writeListeners.add(listener);
  return () => void writeListeners.delete(listener);
}

const written = (cid: string, mid: string) => writeListeners.forEach((listener) => listener(cid, mid));

export async function editMessage(conversation: Conversation, message: Message, text: string) {
  const target = doc(messagesCol(conversation.id), message.id);
  const change = { text, editedAt: serverTimestamp() };
  if (conversation.lastMessage?.id !== message.id) {
    await updateDoc(target, change);
  } else {
    const batch = writeBatch(firebase().db);
    batch.update(target, change);
    batch.update(conversationDoc(conversation.id), {
      lastMessage: { ...conversation.lastMessage, text: storedPreview(message.type, text, message.attachment?.name) },
    });
    // If a newer message arrived meanwhile the preview no longer applies; the edit still does.
    await batch.commit().catch(() => updateDoc(target, change));
  }
  written(conversation.id, message.id);
}

export async function setReaction(cid: string, mid: string, uid: string, emoji: string | null) {
  await updateDoc(doc(messagesCol(cid), mid), { [`reactions.${uid}`]: emoji ?? deleteField() });
  written(cid, mid);
}

export async function markRead(cid: string, uid: string, readCount: number) {
  await setDoc(doc(readStatesCol(uid), cid), { readCount, lastReadAt: serverTimestamp() });
  void shareReceipt(cid, uid);
}

const migrating = new Set<string>();

/**
 * Read positions used to live in the member record, which every member can read.
 * This moves one into the private record the first time it is seen, then clears
 * the old fields. It runs once per conversation and is safe to repeat.
 */
export async function migrateReadState(uid: string, conversation: Pick<Conversation, 'id' | 'messageCount'>) {
  const key = `${uid}/${conversation.id}`;
  if (migrating.has(key)) return;
  migrating.add(key);
  try {
    // A conversation created moments ago may have its record on the way already.
    if ((await getDoc(doc(readStatesCol(uid), conversation.id))).exists()) return;
    const memberRef = doc(membersCol(conversation.id), uid);
    const legacy = (await getDoc(memberRef)).data();
    const readCount = Math.min(typeof legacy?.readCount === 'number' ? legacy.readCount : conversation.messageCount, conversation.messageCount);
    const batch = writeBatch(firebase().db);
    batch.set(doc(readStatesCol(uid), conversation.id), { readCount, lastReadAt: serverTimestamp() });
    if (legacy && ('readCount' in legacy || 'lastReadAt' in legacy)) {
      batch.update(memberRef, { readCount: deleteField(), lastReadAt: deleteField() });
    }
    await batch.commit();
  } catch {
    migrating.delete(key); // tried again next time the list loads
  }
}

const stateDoc = (uid: string, cid: string) => doc(firebase().db, 'users', uid, 'conversationStates', cid);

export type StatePatch = Partial<Omit<ConversationState, 'clearedAt' | 'hidden'>>;

export const setConversationState = (uid: string, cid: string, patch: StatePatch) =>
  setDoc(stateDoc(uid, cid), patch, { merge: true });

/** "Delete for me": only this person's view changes. */
export const hideMessages = (uid: string, cid: string, ids: string[]) =>
  setDoc(stateDoc(uid, cid), { hidden: arrayUnion(...ids) }, { merge: true });

/** Hides everything up to now from this person. Nothing is removed from the server. */
export async function clearHistory(uid: string, cid: string, messageCount: number) {
  await setDoc(stateDoc(uid, cid), { clearedAt: serverTimestamp(), hidden: [], markedUnread: false }, { merge: true });
  await markRead(cid, uid, messageCount);
}
