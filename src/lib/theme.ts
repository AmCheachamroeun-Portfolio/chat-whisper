/** Appearance choices. All are saved on this device only; no account data is involved. */
export type Theme = 'light' | 'dark' | 'system';
export const THEME_KEY = 'cw:theme';

export const WALLPAPERS = [
  { id: 'tide', name: 'Tide' },
  { id: 'silk', name: 'Silk' },
  { id: 'contour', name: 'Contour' },
  { id: 'ridge', name: 'Ridge' },
  { id: 'halo', name: 'Halo' },
  { id: 'strata', name: 'Strata' },
  { id: 'plain', name: 'Plain' },
] as const;

export type Wallpaper = (typeof WALLPAPERS)[number]['id'];
export type Transparency = 'auto' | 'reduced';
export type TextSize = 'small' | 'standard' | 'large' | 'larger';

export interface Appearance {
  wallpaper: Wallpaper;
  transparency: Transparency;
  textSize: TextSize;
  /** Absent means: follow the system's motion setting. */
  motion?: 'reduced';
  /** Absent means comfortable spacing. */
  density?: 'compact';
}

export const DEFAULT_APPEARANCE: Appearance = { wallpaper: 'tide', transparency: 'auto', textSize: 'standard' };
export const APPEARANCE_KEY = 'cw:appearance';

/** Devices with little memory or few cores get solid panels unless blur would cost them nothing. */
export const isLowPowerDevice = (device: { deviceMemory?: number; hardwareConcurrency?: number }) =>
  (device.deviceMemory !== undefined && device.deviceMemory <= 2) ||
  (device.hardwareConcurrency !== undefined && device.hardwareConcurrency <= 2);

/** Accepts only known values, so a damaged or old saved choice cannot break the page. */
export function parseAppearance(saved: string | null): Appearance {
  try {
    const raw = JSON.parse(saved ?? '{}') as Partial<Appearance>;
    return {
      wallpaper: WALLPAPERS.some((w) => w.id === raw.wallpaper) ? raw.wallpaper! : DEFAULT_APPEARANCE.wallpaper,
      transparency: raw.transparency === 'reduced' ? 'reduced' : 'auto',
      textSize: raw.textSize === 'small' || raw.textSize === 'large' || raw.textSize === 'larger' ? raw.textSize : 'standard',
      ...(raw.motion === 'reduced' ? { motion: 'reduced' as const } : {}),
      ...(raw.density === 'compact' ? { density: 'compact' as const } : {}),
    };
  } catch {
    return DEFAULT_APPEARANCE;
  }
}

/** Runs before first paint to avoid a flash of the wrong theme or wallpaper. */
export const themeBootstrap = `(function(){var d=document.documentElement;try{var t=localStorage.getItem('${THEME_KEY}')||'system';d.classList.toggle('dark',t==='dark'||(t==='system'&&matchMedia('(prefers-color-scheme: dark)').matches))}catch(e){}var a={};try{a=JSON.parse(localStorage.getItem('${APPEARANCE_KEY}')||'{}')||{}}catch(e){}if(/^(silk|contour|ridge|halo|strata|plain)$/.test(a.wallpaper))d.dataset.wallpaper=a.wallpaper;if(/^(small|large|larger)$/.test(a.textSize))d.dataset.text=a.textSize;if(a.motion==='reduced')d.dataset.motion='reduced';if(a.density==='compact')d.dataset.density='compact';var n=navigator;if(a.transparency==='reduced'||n.deviceMemory<=2||n.hardwareConcurrency<=2)d.dataset.transparency='reduced'})()`;
