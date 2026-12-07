'use client';

import { create } from 'zustand';
import { announceMessage } from '@/features/notifications/push';
import { memoryStore, openLocalStore, type LocalStore, type OutboxItem } from '@/lib/indexeddb/db';
import type { Message } from '@/types/models';
import { ClientError } from '@/services/api';
import { commitMessage, currentQuote, messageExists } from './repository';
import { announceStoreChange, closeStoreChannel, openStoreChannel } from './store-channel';

/** Minimum spacing between sends; the security rules reject bursts faster than 300 ms. */
const SPACING_MS = 350;
/** A rejection is retried this many times: two devices sending at once can trip the burst limit. */
const AUTO_RETRIES = 2;
const RETRY_DELAY_MS = 700;
const rejections = new Map<string, number>();
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

interface OutboxStore {
  items: OutboxItem[];
}

export const useOutbox = create<OutboxStore>(() => ({ items: [] }));

let store: LocalStore = memoryStore();
let isOpen = false;
let announce: (opened: LocalStore) => void;
const pending = () => new Promise<LocalStore>((resolve) => { announce = resolve; });
let opened = pending();
/** Bumped by every start and stop, so a slow open cannot overwrite a newer session. */
let generation = 0;
let uid: string | null = null;
let running = false;
let caughtUp: (conversationId: string) => boolean | undefined = () => undefined;

const refresh = async () => useOutbox.setState({ items: await store.listOutbox() });
/** After changing the queue: update this tab, and let the others look again. */
const publish = async () => {
  await refresh();
  announceStoreChange({ kind: 'outbox' });
};

/**
 * The signed-in account's device storage. Screens can ask before it has finished
 * opening (child effects run first), so they wait instead of reading a stand-in.
 */
export const localStore = () => opened;

export async function startOutbox(
  userId: string,
  isCaughtUp: (cid: string) => boolean | undefined,
  onDraft: (cid: string, text: string) => void = () => {},
) {
  const run = ++generation;
  const next = await openLocalStore(userId);
  if (run !== generation) return;
  uid = userId;
  caughtUp = isCaughtUp;
  store = next;
  isOpen = true;
  announce(next);
  openStoreChannel(userId, (change) => {
    if (change.kind === 'draft') onDraft(change.cid, change.text);
    else void refresh().then(flush);
  });
  await refresh();
  void flush();
}

export async function stopOutbox(destroy: boolean) {
  generation += 1;
  uid = null;
  closeStoreChannel();
  const closing = store;
  store = memoryStore();
  if (isOpen) {
    isOpen = false;
    opened = pending();
  }
  useOutbox.setState({ items: [] });
  if (destroy) await closing.destroy().catch(() => {});
}

export async function enqueue(item: Omit<OutboxItem, 'createdAt' | 'status'>) {
  await opened;
  try {
    await store.putOutbox({ ...item, createdAt: Date.now(), status: 'queued' });
  } catch {
    throw new ClientError('This device is out of storage, so the message wasn’t queued. Free some space and try again.', 'storage_full');
  }
  await publish();
  void flush();
}

export async function retry(id: string) {
  const item = useOutbox.getState().items.find((i) => i.id === id);
  if (!item) return;
  await store.putOutbox({ ...item, status: 'queued' });
  await publish();
  void flush();
}

export async function discard(id: string) {
  await store.removeOutbox(id);
  await publish();
}

/** Sends queued messages one at a time, in order. Safe to call repeatedly. */
export async function flush(): Promise<void> {
  if (running || !uid) return;
  running = true;
  const work = async () => {
    for (;;) {
      const sender = uid;
      const item = (await store.listOutbox()).find((i) => i.status === 'queued');
      if (!sender || !item) return;
      try {
        // While offline this stays pending until the connection returns.
        await commitMessage(sender, item, caughtUp(item.conversationId));
        if (sender !== uid) return;
        await store.removeOutbox(item.id);
        rejections.delete(item.id);
      } catch (error) {
        if (sender !== uid) return;
        await recover(item, error);
      }
      await publish();
      await pause(SPACING_MS);
    }
  };
  try {
    // The lock stops several tabs from sending the same queue at once.
    if (navigator.locks) await navigator.locks.request(`cw-outbox-${uid}`, work);
    else await work();
  } finally {
    running = false;
  }
  if (uid && (await store.listOutbox()).some((i) => i.status === 'queued')) void flush();
}

/** Decides what happens to a rejected message: delivered already, try again, or give up. */
async function recover(item: OutboxItem, error?: unknown) {
  const { conversationId: cid, replyTo } = item;
  // A retry of an already delivered ID is rejected by the rules: treat it as sent.
  if (await messageExists(cid, item.id)) {
    // It may have arrived just before the app closed, with nobody told yet. Repeats are ignored.
    announceMessage(cid, item.id);
    return store.removeOutbox(item.id);
  }
  // The quoted message was edited or deleted while this reply waited. The rules accept
  // only its present words, so the quotation is taken again.
  if (replyTo) {
    const quote = await currentQuote(cid, replyTo.id);
    if (quote && (quote.preview !== replyTo.preview || quote.type !== replyTo.type)) {
      return store.putOutbox({ ...item, replyTo: quote });
    }
  }
  const count = (rejections.get(item.id) ?? 0) + 1;
  if (count <= AUTO_RETRIES) {
    rejections.set(item.id, count);
    return pause(RETRY_DELAY_MS);
  }
  rejections.delete(item.id);
  // The reason is only visible here: a refusal by the database rules is `permission-denied`.
  const code = typeof (error as { code?: unknown } | undefined)?.code === 'string' ? (error as { code: string }).code : 'unknown';
  console.error(`[ChatWhisper] A message was refused by the server (${code}). If this says permission-denied, the deployed firestore.rules may be older than this app.`);
  return store.putOutbox({ ...item, status: 'failed' });
}

export function outboxMessage(item: OutboxItem, senderId: string): Message {
  return {
    id: item.id, senderId, type: item.type, text: item.text, createdAt: item.createdAt,
    editedAt: null, deletedAt: null, replyTo: item.replyTo, forwarded: false,
    attachment: item.attachment, reactions: {}, system: null,
    pending: true, failed: item.status === 'failed',
  };
}
