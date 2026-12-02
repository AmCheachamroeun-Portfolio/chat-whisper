export type Shortcut = 'search' | 'find' | 'details' | 'help' | 'next' | 'previous';

type Press = Pick<KeyboardEvent, 'key' | 'code' | 'metaKey' | 'ctrlKey' | 'altKey' | 'shiftKey'>;

/** Which shortcut a key press asks for. `typing` is true when a text field has focus. */
export function shortcutFor(e: Press, typing: boolean): Shortcut | null {
  const command = (e.metaKey || e.ctrlKey) && !e.altKey;
  if (command) {
    // `code` is the physical key, so this works on layouts where Shift changes the character.
    if (e.code === 'KeyK' && !e.shiftKey) return 'search';
    if (e.code === 'KeyF' && e.shiftKey) return 'find';
    if (e.code === 'KeyI' && !e.shiftKey) return 'details';
    if (e.key === '/') return 'help';
    return null;
  }
  if (e.altKey && !e.metaKey && !e.ctrlKey && !e.shiftKey) {
    if (e.key === 'ArrowDown') return 'next';
    if (e.key === 'ArrowUp') return 'previous';
    return null;
  }
  return e.key === '?' && !typing && !e.altKey ? 'help' : null;
}

/** The list index to open next. With nothing open, moving starts from the matching end. */
export function neighbour(count: number, current: number, step: 1 | -1) {
  if (count === 0) return null;
  if (current < 0) return step === 1 ? 0 : count - 1;
  const next = current + step;
  return next >= 0 && next < count ? next : null;
}

export const SHORTCUT_HELP: Array<{ keys: string[]; label: string }> = [
  { keys: ['mod', 'K'], label: 'Search conversations' },
  { keys: ['alt', '↑'], label: 'Previous conversation' },
  { keys: ['alt', '↓'], label: 'Next conversation' },
  { keys: ['mod', 'shift', 'F'], label: 'Search in this conversation' },
  { keys: ['mod', 'I'], label: 'Show or hide details' },
  { keys: ['Enter'], label: 'Send, when “Press Enter to send” is on' },
  { keys: ['shift', 'Enter'], label: 'New line' },
  { keys: ['Esc'], label: 'Close, or cancel a reply or edit' },
  { keys: ['?'], label: 'Show this list' },
];
