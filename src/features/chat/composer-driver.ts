import { DELETED_PREVIEW } from '@/lib/constants';
import type { Attachment, Message, MessageType, ReplyRef } from '@/types/models';
import { storedPreview } from './model';

export type SendableType = Exclude<MessageType, 'system'>;

export interface OutgoingMessage {
  type: SendableType;
  text: string;
  replyTo: ReplyRef | null;
  attachment: Attachment | null;
}

export interface UploadItem {
  file: Blob;
  name: string;
  kind: 'image' | 'video' | 'file' | 'voice';
  duration?: number;
}

/**
 * Everything the composer asks of the outside world. The app backs it with
 * Firebase and Cloudinary; the guest demo keeps it all in the page.
 */
export interface ComposerDriver {
  enterToSend: boolean;
  loadDraft: () => Promise<string>;
  saveDraft: (text: string) => void;
  typing: { signal: () => void; stop: () => void };
  upload: (item: UploadItem, options: { signal: AbortSignal; onProgress: (fraction: number) => void }) => Promise<Attachment>;
  send: (message: OutgoingMessage) => Promise<void>;
  /** Keeps a picked file on the device until it is sent or removed. Absent where nothing is stored. */
  keptFile?: {
    load: () => Promise<{ file: Blob; name: string; kind: 'image' | 'video' | 'file' } | null>;
    /** null forgets it. */
    keep: (item: { file: Blob; name: string; kind: 'image' | 'video' | 'file' } | null) => void;
  };
  edit: (message: Message, text: string) => Promise<void>;
}

export const replyRefFor = (m: Message): ReplyRef => ({
  id: m.id, senderId: m.senderId, type: m.type === 'system' ? 'text' : m.type,
  preview: m.deletedAt ? DELETED_PREVIEW : storedPreview(m.type, m.text, m.attachment?.name),
});
