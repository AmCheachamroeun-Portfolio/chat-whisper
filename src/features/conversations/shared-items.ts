/** Picks shared items out of a page of messages. Pure, so what is left out is easy to check. */
import { isShownTo } from '@/features/chat/model';
import type { Attachment, ConversationState, Message } from '@/types/models';
import { linkSegments } from '@/utils/text';

export interface SharedItem {
  /** Unique within a tab: a message can hold several links. */
  key: string;
  messageId: string;
  createdAt: number;
  attachment: Attachment | null;
  link: string | null;
}

export function sharedItems(messages: Message[], want: 'attachment' | 'link', state: Pick<ConversationState, 'hidden' | 'clearedAt'>): SharedItem[] {
  return messages
    .filter((m) => !m.deletedAt && isShownTo(m, state))
    .flatMap((m): SharedItem[] => {
      const base = { messageId: m.id, createdAt: m.createdAt };
      if (want === 'attachment') return m.attachment ? [{ ...base, key: m.id, attachment: m.attachment, link: null }] : [];
      const links = new Set(linkSegments(m.text).flatMap((s) => s.href ?? []));
      return [...links].map((link, i) => ({ ...base, key: `${m.id}:${i}`, attachment: null, link }));
    });
}

/** The site a link points to, read from the address itself. Nothing is fetched. */
export function linkHost(href: string): string {
  try {
    return new URL(href).hostname.replace(/^www\./, '');
  } catch {
    return href;
  }
}
