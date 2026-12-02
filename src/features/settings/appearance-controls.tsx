'use client';

import { Check } from 'lucide-react';
import { useSyncExternalStore } from 'react';
import { Switch } from '@/components/ui/field';
import { useAppearance } from '@/hooks/use-appearance';
import { useTheme } from '@/hooks/use-theme';
import { isLowPowerDevice, WALLPAPERS, type TextSize, type Theme, type Wallpaper } from '@/lib/theme';
import { cn } from '@/utils/cn';

const THEMES: Array<[Theme, string]> = [['light', 'Light'], ['dark', 'Dark'], ['system', 'System']];
const SIZES: Array<[TextSize, string]> = [['standard', 'Standard'], ['large', 'Large']];
const PREVIEW = { light: { page: '#e3e9f4', other: '#ffffff', own: '#2a5fc0' }, dark: { page: '#0f1524', other: '#232b3a', own: '#2b58a9' } };

const choice = 'cursor-pointer rounded-[16px] border bg-surface/85 p-1.5 text-center transition-shadow has-focus-visible:outline-2 has-focus-visible:outline-accent-text';
const chosen = 'border-accent ring-1 ring-accent';

const never = () => () => {};
/** True on devices where blur is switched off automatically. Unknown during server rendering. */
const useLowPowerDevice = () => useSyncExternalStore(never, () => isLowPowerDevice(navigator as Navigator & { deviceMemory?: number }), () => false);

function Swatch({ wallpaper }: { wallpaper: Wallpaper }) {
  if (wallpaper === 'plain') return <span aria-hidden="true" className="block aspect-[3/4] rounded-[11px] border border-line bg-canvas" />;
  const layer = (tone: 'light' | 'dark', visibility: string) => (
    <span className={cn('absolute inset-0 bg-cover bg-center', visibility)} style={{ backgroundImage: `url('/wallpapers/${wallpaper}-${tone}.svg')` }} />
  );
  return (
    <span aria-hidden="true" className="relative block aspect-[3/4] overflow-hidden rounded-[11px]">
      {layer('light', 'dark:hidden')}
      {layer('dark', 'hidden dark:block')}
    </span>
  );
}

/** Theme, wallpaper and reading comfort. Saved on this device, so no account is needed. */
export function AppearanceControls() {
  const [theme, setTheme] = useTheme();
  const [appearance, setAppearance] = useAppearance();
  const lowPower = useLowPowerDevice();
  const legend = 'mb-2 px-1 text-[13px] font-semibold text-muted';

  return (
    <>
      <fieldset>
        <legend className={legend}>Theme</legend>
        <div className="grid grid-cols-3 gap-2.5">
          {THEMES.map(([value, label]) => (
            <label key={value} className={cn(choice, theme === value ? chosen : 'border-line')}>
              <input type="radio" name="theme" value={value} checked={theme === value} onChange={() => setTheme(value)} className="sr-only" />
              <span aria-hidden="true" className="flex h-16 overflow-hidden rounded-[11px] border border-line">
                {(value === 'system' ? (['light', 'dark'] as const) : [value]).map((tone) => (
                  <span key={tone} className="flex flex-1 flex-col justify-end gap-1 p-1.5" style={{ background: PREVIEW[tone].page }}>
                    <span className="h-2.5 w-3/5 rounded-full" style={{ background: PREVIEW[tone].other }} />
                    <span className="h-2.5 w-1/2 self-end rounded-full" style={{ background: PREVIEW[tone].own }} />
                  </span>
                ))}
              </span>
              <span className="mt-1.5 block text-[13.5px] font-medium">{label}</span>
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset>
        <legend className={legend}>Wallpaper</legend>
        <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-5">
          {WALLPAPERS.map(({ id, name }) => (
            <label key={id} className={cn(choice, 'relative', appearance.wallpaper === id ? chosen : 'border-line')}>
              <input type="radio" name="wallpaper" value={id} checked={appearance.wallpaper === id} onChange={() => setAppearance({ wallpaper: id })} className="sr-only" />
              <Swatch wallpaper={id} />
              {appearance.wallpaper === id && <span aria-hidden="true" className="absolute top-2.5 right-2.5 flex size-5 items-center justify-center rounded-full bg-accent text-accent-ink"><Check className="size-3.5" /></span>}
              <span className="mt-1.5 block text-[13px] font-medium">{name}</span>
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset>
        <legend className={legend}>Message text</legend>
        <div className="grid grid-cols-2 gap-1 rounded-full bg-hover p-[3px]">
          {SIZES.map(([value, label]) => (
            <label key={value} className={cn('flex h-9 cursor-pointer items-center justify-center rounded-full text-[14px] font-medium has-focus-visible:outline-2 has-focus-visible:outline-accent-text', appearance.textSize === value ? 'bg-surface shadow-bubble' : 'text-muted')}>
              <input type="radio" name="text-size" value={value} checked={appearance.textSize === value} onChange={() => setAppearance({ textSize: value })} className="sr-only" />
              {label}
            </label>
          ))}
        </div>
      </fieldset>

      <div className="rounded-[18px] border border-line bg-surface/85 px-4">
        <Switch label="Reduce transparency" disabled={lowPower}
          description={lowPower ? 'On automatically, to keep ChatWhisper smooth on this device.' : 'Solid panels in place of frosted glass. Easier to read, and lighter on older devices.'}
          checked={lowPower || appearance.transparency === 'reduced'} onChange={(on) => setAppearance({ transparency: on ? 'reduced' : 'auto' })} />
      </div>
      <p className="px-1 text-[13px] text-faint">Appearance is saved on this device.</p>
    </>
  );
}
