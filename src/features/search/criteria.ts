/** What a message search asks for. Pure: the same rules apply to saved and fetched messages. */
import { matchesSearch } from '@/features/chat/model';
import type { Message } from '@/types/models';

export type SearchKind = 'all' | 'media' | 'documents' | 'voice' | 'links';

export const SEARCH_KINDS: Array<[SearchKind, string]> = [
  ['all', 'All'], ['media', 'Photos & video'], ['documents', 'Documents'], ['voice', 'Voice'], ['links', 'Links'],
];

export interface Criteria {
  query: string;
  kind: SearchKind;
  sender: string | null;
  /** Inclusive bounds in ms, or null. */
  from: number | null;
  to: number | null;
}

export const NO_CRITERIA: Criteria = { query: '', kind: 'all', sender: null, from: null, to: null };

export const isSearching = (c: Criteria) => !!c.query.trim() || c.kind !== 'all' || c.sender !== null || c.from !== null || c.to !== null;

const OF_KIND: Record<SearchKind, (m: Message) => boolean> = {
  all: () => true,
  media: (m) => m.type === 'image' || m.type === 'video',
  documents: (m) => m.type === 'file',
  voice: (m) => m.type === 'voice',
  links: (m) => /\bhttps?:\/\//i.test(m.text),
};

/** Deleted and system messages never match. */
export function matches(m: Message, c: Criteria): boolean {
  return m.type !== 'system' && m.deletedAt === null
    && OF_KIND[c.kind](m)
    && (c.sender === null || m.senderId === c.sender)
    && (c.from === null || m.createdAt >= c.from)
    && (c.to === null || m.createdAt <= c.to)
    && matchesSearch(`${m.text} ${m.attachment?.name ?? ''}`, c.query);
}

/** A date field's value ("2026-03-09") as the first or last moment of that day here. */
export function dayBound(value: string, edge: 'start' | 'end'): number | null {
  const parts = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!parts) return null;
  const date = new Date(Number(parts[1]), Number(parts[2]) - 1, Number(parts[3]));
  if (edge === 'end') date.setHours(23, 59, 59, 999);
  return date.getTime();
}
