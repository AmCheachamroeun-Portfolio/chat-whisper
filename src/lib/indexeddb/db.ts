/**
 * Dexie stores only what Firestore's own offline cache cannot: drafts, unsent
 * messages and pictures chosen as wallpapers.
 * Synced data is never duplicated here. Each account gets its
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
/** Long, so that an unsent message is not dropped just because the app stayed closed for a while. */
export const OUTBOX_TTL_MS = 30 * 86_400_000;
const MAX_DRAFTS = 50;

export interface LocalWallpaper {
  /** A conversation ID. */
  key: string;
  image: Blob;
}

class UserDatabase extends Dexie {
  drafts!: Table<Draft, string>;
  outbox!: Table<OutboxItem, string>;
  wallpapers!: Table<LocalWallpaper, string>;
  constructor(uid: string) {
    super(databaseName(uid));
    this.version(1).stores({ drafts: 'conversationId, updatedAt', outbox: 'id, createdAt' });
    // Adds a table; existing drafts and unsent messages are untouched.
    this.version(2).stores({ wallpapers: 'key' });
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
  getWallpaper(key: string): Promise<Blob | null>;
  listWallpapers(): Promise<LocalWallpaper[]>;
  /** null removes the picture. */
  saveWallpaper(key: string, image: Blob | null): Promise<void>;
  destroy(): Promise<void>;
  persistent: boolean;
}

export function memoryStore(): LocalStore {
  const drafts = new Map<string, string>();
  const outbox = new Map<string, OutboxItem>();
  const wallpapers = new Map<string, Blob>();
  return {
    persistent: false,
    getDraft: async (id) => drafts.get(id) ?? '',
    listDrafts: async () => [...drafts].map(([conversationId, text]) => ({ conversationId, text })),
    saveDraft: async (id, text) => void (text ? drafts.set(id, text) : drafts.delete(id)),
    listOutbox: async () => [...outbox.values()].sort((a, b) => a.createdAt - b.createdAt),
    putOutbox: async (item) => void outbox.set(item.id, item),
    removeOutbox: async (id) => void outbox.delete(id),
    getWallpaper: async (key) => wallpapers.get(key) ?? null,
    listWallpapers: async () => [...wallpapers].map(([key, image]) => ({ key, image })),
    saveWallpaper: async (key, image) => void (image ? wallpapers.set(key, image) : wallpapers.delete(key)),
    destroy: async () => { drafts.clear(); outbox.clear(); wallpapers.clear(); },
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
      getWallpaper: async (key) => (await db.wallpapers.get(key))?.image ?? null,
      listWallpapers: () => db.wallpapers.toArray(),
      saveWallpaper: async (key, image) => {
        if (image) await db.wallpapers.put({ key, image });
        else await db.wallpapers.delete(key);
      },
      destroy: () => db.delete(),
    };
  } catch {
    return memoryStore();
  }
}
