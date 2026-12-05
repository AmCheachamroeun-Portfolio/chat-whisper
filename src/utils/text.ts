/** Truncates by code points so emoji are never split. */
export function truncate(text: string, max: number): string {
  const chars = Array.from(text);
  return chars.length <= max ? text : `${chars.slice(0, max - 1).join('')}…`;
}

/**
 * The longest start of the text that fits in `max` UTF-16 units without splitting a
 * character. Nothing is added or rewritten, so the database rules can check the result.
 */
export function clipStart(text: string, max: number): string {
  if (text.length <= max) return text;
  const last = text.charCodeAt(max - 1);
  return text.slice(0, last >= 0xd800 && last <= 0xdbff ? max - 1 : max);
}

export const codePointLength = (text: string): number => Array.from(text).length;

export interface Segment {
  text: string;
  match: boolean;
}

/** Splits text around case-insensitive matches of query, for highlighting without innerHTML. */
export function highlightSegments(text: string, query: string): Segment[] {
  const words = [...new Set(foldChar(query).folded.split(/\s+/).filter(Boolean))];
  if (!words.length) return [{ text, match: false }];
  // Search a folded copy, keeping each folded position's place in the original so accents survive.
  const { folded, origin } = foldChar(text);
  const marked = new Array<boolean>(text.length).fill(false);
  for (const word of words) {
    for (let at = folded.indexOf(word); at !== -1; at = folded.indexOf(word, at + word.length)) {
      const from = origin[at]!;
      const to = origin[at + word.length - 1]! + 1;
      for (let i = from; i < to; i += 1) marked[i] = true;
    }
  }
  const segments: Segment[] = [];
  let start = 0;
  for (let i = 1; i <= text.length; i += 1) {
    if (i === text.length || marked[i] !== marked[start]) {
      segments.push({ text: text.slice(start, i), match: marked[start]! });
      start = i;
    }
  }
  return segments.length ? segments : [{ text, match: false }];
}

/** Lowercases and drops Latin accents, remembering which original character each result came from. */
function foldChar(text: string): { folded: string; origin: number[] } {
  let folded = '';
  const origin: number[] = [];
  for (let i = 0; i < text.length; ) {
    const point = text.codePointAt(i)!;
    const width = point > 0xffff ? 2 : 1;
    const piece = text.slice(i, i + width).normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    for (let k = 0; k < piece.length; k += 1) origin.push(i + Math.min(k, width - 1));
    folded += piece;
    i += width;
  }
  return { folded, origin };
}

export type LinkSegment = { text: string; href: string | null };

/** Finds http(s) links only, so no script or data URLs can ever become clickable. */
export function linkSegments(text: string): LinkSegment[] {
  const pattern = /\bhttps?:\/\/[^\s<>"']+[^\s<>"'.,;:!?)\]]/gi;
  const out: LinkSegment[] = [];
  let from = 0;
  for (const match of text.matchAll(pattern)) {
    if (match.index > from) out.push({ text: text.slice(from, match.index), href: null });
    out.push({ text: match[0], href: match[0] });
    from = match.index + match[0].length;
  }
  if (from < text.length) out.push({ text: text.slice(from), href: null });
  return out;
}
