/**
 * Dexie stores only what Firestore's own offline cache cannot: drafts and
 * unsent messages. Synced data is never duplicated here. Each account gets its
 * own database, deleted on sign-out. If IndexedDB is unavailable (private mode,
 * quota), an in-memory store keeps the app working for the session.
 */
import Dexie, { type Table } from 'dexie';
import type { Attachment, ReplyRef, UserMessageType } from '@/types/models';

export interface Draft {
  conversationId: string;
  text: string;
  updatedAt: number;
}

export interface OutboxItem {
  id: string;
  conversationId: string;
  type: UserMessageType;
  text: string;
  replyTo: ReplyRef | null;
  attachment: Attachment | null;
  createdAt: number;
  status: 'queued' | 'failed';
}

export const DRAFT_TTL_MS = 30 * 86_400_000;
export const OUTBOX_TTL_MS = 7 * 86_400_000;
const MAX_DRAFTS = 50;

class UserDatabase extends Dexie {
  drafts!: Table<Draft, string>;
  outbox!: Table<OutboxItem, string>;
  constructor(uid: string) {
    super(databaseName(uid));
    this.version(1).stores({ drafts: 'conversationId, updatedAt', outbox: 'id, createdAt' });
  }
}

export const databaseName = (uid: string) => `chatwhisper-${uid}`;

export interface LocalStore {
  getDraft(conversationId: string): Promise<string>;
  listDrafts(): Promise<Array<Pick<Draft, 'conversationId' | 'text'>>>;
  saveDraft(conversationId: string, text: string): Promise<void>;
  listOutbox(): Promise<OutboxItem[]>;
  putOutbox(item: OutboxItem): Promise<void>;
  removeOutbox(id: string): Promise<void>;
  destroy(): Promise<void>;
  persistent: boolean;
}

export function memoryStore(): LocalStore {
  const drafts = new Map<string, string>();
  const outbox = new Map<string, OutboxItem>();
  return {
    persistent: false,
    getDraft: async (id) => drafts.get(id) ?? '',
    listDrafts: async () => [...drafts].map(([conversationId, text]) => ({ conversationId, text })),
    saveDraft: async (id, text) => void (text ? drafts.set(id, text) : drafts.delete(id)),
    listOutbox: async () => [...outbox.values()].sort((a, b) => a.createdAt - b.createdAt),
    putOutbox: async (item) => void outbox.set(item.id, item),
    removeOutbox: async (id) => void outbox.delete(id),
    destroy: async () => { drafts.clear(); outbox.clear(); },
  };
}

export async function openLocalStore(uid: string): Promise<LocalStore> {
  try {
    const db = new UserDatabase(uid);
    await db.open();
    // Expire stale entries and cap the number of drafts.
    await db.drafts.where('updatedAt').below(Date.now() - DRAFT_TTL_MS).delete();
    await db.outbox.where('createdAt').below(Date.now() - OUTBOX_TTL_MS).delete();
    const extra = (await db.drafts.count()) - MAX_DRAFTS;
    if (extra > 0) await db.drafts.orderBy('updatedAt').limit(extra).delete();
    return {
      persistent: true,
      getDraft: async (id) => (await db.drafts.get(id))?.text ?? '',
      listDrafts: () => db.drafts.toArray(),
      saveDraft: async (conversationId, text) => {
        if (text) await db.drafts.put({ conversationId, text, updatedAt: Date.now() });
        else await db.drafts.delete(conversationId);
      },
      listOutbox: () => db.outbox.orderBy('createdAt').toArray(),
      putOutbox: async (item) => void (await db.outbox.put(item)),
      removeOutbox: (id) => db.outbox.delete(id),
      destroy: () => db.delete(),
    };
  } catch {
    return memoryStore();
  }
}
