import { runInNewContext } from 'node:vm';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { neighbour, shortcutFor } from '@/features/shortcuts/keys';
import { DEFAULT_APPEARANCE, isLowPowerDevice, parseAppearance, themeBootstrap, WALLPAPERS } from '@/lib/theme';

const press = (over: Partial<Parameters<typeof shortcutFor>[0]>) =>
  ({ key: '', code: '', metaKey: false, ctrlKey: false, altKey: false, shiftKey: false, ...over });

describe('keyboard shortcuts', () => {
  it('reads command shortcuts with either modifier, even while typing', () => {
    expect(shortcutFor(press({ code: 'KeyK', key: 'k', metaKey: true }), true)).toBe('search');
    expect(shortcutFor(press({ code: 'KeyK', key: 'k', ctrlKey: true }), false)).toBe('search');
    expect(shortcutFor(press({ code: 'KeyF', key: 'F', ctrlKey: true, shiftKey: true }), true)).toBe('find');
    expect(shortcutFor(press({ code: 'KeyI', key: 'i', metaKey: true }), false)).toBe('details');
  });

  it('leaves browser shortcuts alone', () => {
    // Plain Find in page, and developer tools.
    expect(shortcutFor(press({ code: 'KeyF', key: 'f', metaKey: true }), false)).toBeNull();
    expect(shortcutFor(press({ code: 'KeyI', key: 'i', ctrlKey: true, shiftKey: true }), false)).toBeNull();
    // AltGr arrives as Ctrl+Alt on Windows and must still type its character.
    expect(shortcutFor(press({ code: 'KeyK', key: 'ĸ', ctrlKey: true, altKey: true }), true)).toBeNull();
  });

  it('only treats a question mark as help outside text fields', () => {
    expect(shortcutFor(press({ key: '?', shiftKey: true }), false)).toBe('help');
    expect(shortcutFor(press({ key: '?', shiftKey: true }), true)).toBeNull();
  });

  it('moves between conversations without wrapping around', () => {
    expect(shortcutFor(press({ key: 'ArrowDown', altKey: true }), true)).toBe('next');
    expect(neighbour(3, -1, 1)).toBe(0);
    expect(neighbour(3, -1, -1)).toBe(2);
    expect(neighbour(3, 1, 1)).toBe(2);
    expect(neighbour(3, 2, 1)).toBeNull();
    expect(neighbour(0, -1, 1)).toBeNull();
  });
});

describe('saved appearance', () => {
  it('ignores damaged or unknown values', () => {
    for (const saved of [null, '', 'not json', 'null', '{"wallpaper":"nope","textSize":9}']) {
      expect(parseAppearance(saved)).toEqual(DEFAULT_APPEARANCE);
    }
    expect(parseAppearance('{"wallpaper":"silk","textSize":"large","transparency":"reduced"}'))
      .toEqual({ wallpaper: 'silk', textSize: 'large', transparency: 'reduced' });
  });

  it('simplifies effects on modest hardware only', () => {
    expect(isLowPowerDevice({ deviceMemory: 2 })).toBe(true);
    expect(isLowPowerDevice({ hardwareConcurrency: 2 })).toBe(true);
    expect(isLowPowerDevice({ deviceMemory: 8, hardwareConcurrency: 8 })).toBe(false);
    expect(isLowPowerDevice({})).toBe(false);
  });

  const boot = (stored: Record<string, string>, device: object = {}) => {
    const dataset: Record<string, string> = {};
    let dark = false;
    runInNewContext(themeBootstrap, {
      document: { documentElement: { dataset, classList: { toggle: (_: string, on: boolean) => { dark = on; } } } },
      localStorage: { getItem: (key: string) => stored[key] ?? null },
      matchMedia: () => ({ matches: false }),
      navigator: device,
    });
    return { dataset, dark };
  };

  it('is applied before first paint', () => {
    expect(boot({ 'cw:theme': 'dark', 'cw:appearance': '{"wallpaper":"ridge","textSize":"large"}' }))
      .toEqual({ dark: true, dataset: { wallpaper: 'ridge', text: 'large' } });
    expect(boot({}, { hardwareConcurrency: 2 }).dataset).toEqual({ transparency: 'reduced' });
    expect(boot({ 'cw:appearance': '{broken' }).dataset).toEqual({});
  });

  it('ships a light and dark file for every wallpaper', () => {
    for (const { id } of WALLPAPERS.filter((w) => w.id !== 'plain')) {
      for (const tone of ['light', 'dark']) {
        expect(existsSync(fileURLToPath(new URL(`../../public/wallpapers/${id}-${tone}.svg`, import.meta.url)))).toBe(true);
      }
    }
  });
});
