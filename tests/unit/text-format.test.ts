import { describe, expect, it } from 'vitest';
import { formatBytes, formatDayLabel, formatDuration, formatLastSeen } from '@/utils/format';
import { highlightSegments, linkSegments, truncate } from '@/utils/text';
import { minutes, NOON } from './factories';

describe('text', () => {
  it('truncates without splitting emoji', () => {
    expect(truncate('🙂🙂🙂', 2)).toBe('🙂…');
    expect(truncate('ok', 2)).toBe('ok');
  });

  it('highlights every case-insensitive match', () => {
    expect(highlightSegments('Map map', 'map').filter((s) => s.match).map((s) => s.text)).toEqual(['Map', 'map']);
    expect(highlightSegments('abc', '')).toEqual([{ text: 'abc', match: false }]);
  });

  it('links only http addresses and leaves trailing punctuation out', () => {
    expect(linkSegments('see https://example.com/a.')[1]).toEqual({ text: 'https://example.com/a', href: 'https://example.com/a' });
    for (const hostile of ['javascript:alert(1)', 'data:text/html,x', '<img src=x onerror=alert(1)>']) {
      expect(linkSegments(hostile).every((s) => s.href === null)).toBe(true);
    }
  });
});

describe('formatting', () => {
  it('describes days and last seen relative to now', () => {
    expect(formatDayLabel(NOON, NOON)).toBe('Today');
    expect(formatDayLabel(NOON - 86_400_000, NOON)).toBe('Yesterday');
    expect(formatLastSeen(NOON - 20_000, NOON)).toBe('Last seen just now');
    expect(formatLastSeen(NOON - minutes(5), NOON)).toBe('Last seen 5 min ago');
  });

  it('formats sizes and durations', () => {
    expect([formatBytes(12), formatBytes(2048), formatBytes(3 * 1024 * 1024)]).toEqual(['12 B', '2 KB', '3.0 MB']);
    expect(formatDuration(65.4)).toBe('1:05');
  });
});
