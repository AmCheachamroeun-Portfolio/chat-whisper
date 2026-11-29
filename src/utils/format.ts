const time = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });
const weekday = new Intl.DateTimeFormat(undefined, { weekday: 'short' });
const shortDate = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short' });
const longDate = new Intl.DateTimeFormat(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
const fullDate = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'long', year: 'numeric' });

const startOfDay = (ms: number) => new Date(ms).setHours(0, 0, 0, 0);
const daysAgo = (ms: number, now: number) => Math.round((startOfDay(now) - startOfDay(ms)) / 86_400_000);

export const formatTime = (ms: number): string => time.format(ms);

export const isSameDay = (a: number, b: number): boolean => startOfDay(a) === startOfDay(b);

/** Compact timestamp for the conversation list. */
export function formatListTime(ms: number, now = Date.now()): string {
  const diff = daysAgo(ms, now);
  if (diff <= 0) return time.format(ms);
  if (diff < 7) return weekday.format(ms);
  return shortDate.format(ms);
}

export function formatDayLabel(ms: number, now = Date.now()): string {
  const diff = daysAgo(ms, now);
  if (diff <= 0) return 'Today';
  if (diff === 1) return 'Yesterday';
  return new Date(ms).getFullYear() === new Date(now).getFullYear() ? longDate.format(ms) : fullDate.format(ms);
}

export function formatLastSeen(ms: number, now = Date.now()): string {
  const minutes = Math.floor((now - ms) / 60_000);
  if (minutes < 1) return 'Last seen just now';
  if (minutes < 60) return `Last seen ${minutes} min ago`;
  const diff = daysAgo(ms, now);
  if (diff === 0) return `Last seen at ${time.format(ms)}`;
  if (diff === 1) return `Last seen yesterday at ${time.format(ms)}`;
  return `Last seen ${shortDate.format(ms)}`;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
