/** Appearance choices. All are saved on this device only; no account data is involved. */
export type Theme = 'light' | 'dark' | 'system';
export const THEME_KEY = 'cw:theme';

export const WALLPAPERS = [
  { id: 'tide', name: 'Tide' },
  { id: 'silk', name: 'Silk' },
  { id: 'contour', name: 'Contour' },
  { id: 'ridge', name: 'Ridge' },
  { id: 'plain', name: 'Plain' },
] as const;

export type Wallpaper = (typeof WALLPAPERS)[number]['id'];
export type Transparency = 'auto' | 'reduced';
export type TextSize = 'standard' | 'large';

export interface Appearance {
  wallpaper: Wallpaper;
  transparency: Transparency;
  textSize: TextSize;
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
      textSize: raw.textSize === 'large' ? 'large' : 'standard',
    };
  } catch {
    return DEFAULT_APPEARANCE;
  }
}

/** Runs before first paint to avoid a flash of the wrong theme or wallpaper. */
export const themeBootstrap = `(function(){var d=document.documentElement;try{var t=localStorage.getItem('${THEME_KEY}')||'system';d.classList.toggle('dark',t==='dark'||(t==='system'&&matchMedia('(prefers-color-scheme: dark)').matches))}catch(e){}var a={};try{a=JSON.parse(localStorage.getItem('${APPEARANCE_KEY}')||'{}')||{}}catch(e){}if(/^(silk|contour|ridge|plain)$/.test(a.wallpaper))d.dataset.wallpaper=a.wallpaper;if(a.textSize==='large')d.dataset.text='large';var n=navigator;if(a.transparency==='reduced'||n.deviceMemory<=2||n.hardwareConcurrency<=2)d.dataset.transparency='reduced'})()`;
