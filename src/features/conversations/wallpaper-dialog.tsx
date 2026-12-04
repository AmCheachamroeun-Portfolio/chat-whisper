'use client';

import { ImagePlus, Trash2 } from 'lucide-react';
import { useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Swatch } from '@/features/settings/appearance-controls';
import { IMAGE_MIME_TYPES } from '@/lib/constants';
import { WALLPAPERS } from '@/lib/theme';
import { toastError } from '@/stores/toast';
import { cn } from '@/utils/cn';
import { chooseCustomWallpaper, removeCustomWallpaper, useCustomWallpaper } from './chat-wallpaper';

const choice = 'rounded-[16px] border bg-surface/85 p-1.5 text-center';

/** A wallpaper for one conversation. Bundled ones follow the account; a chosen picture stays here. */
export function WallpaperDialog({ cid, bundled, onBundled, onClose }: {
  cid: string;
  bundled: string | null;
  onBundled: (id: string | null) => void;
  onClose: () => void;
}) {
  const custom = useCustomWallpaper(cid);
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);

  const pick = async (id: string | null) => {
    if (custom) await removeCustomWallpaper(cid).catch(() => {});
    onBundled(id);
  };

  return (
    <Dialog open onClose={onClose} title="Conversation wallpaper"
      footer={<Button size="sm" onClick={onClose}>Done</Button>}>
      <div className="grid grid-cols-3 gap-2.5" role="group" aria-label="Bundled wallpapers">
        <button type="button" aria-pressed={!custom && !bundled} onClick={() => void pick(null)}
          className={cn(choice, !custom && !bundled ? 'border-accent ring-1 ring-accent' : 'border-line')}>
          <span aria-hidden="true" className="flex aspect-[3/4] items-center justify-center rounded-[11px] border border-dashed border-line-strong text-[12px] text-faint">App</span>
          <span className="mt-1.5 block text-[13px] font-medium">Default</span>
        </button>
        {WALLPAPERS.map(({ id, name }) => (
          <button key={id} type="button" aria-pressed={!custom && bundled === id} onClick={() => void pick(id)}
            className={cn(choice, !custom && bundled === id ? 'border-accent ring-1 ring-accent' : 'border-line')}>
            <Swatch wallpaper={id} />
            <span className="mt-1.5 block text-[13px] font-medium">{name}</span>
          </button>
        ))}
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        <Button variant="secondary" size="sm" loading={busy} onClick={() => input.current?.click()}>
          <ImagePlus className="size-4" aria-hidden="true" />{custom ? 'Change picture' : 'Use my own picture'}
        </Button>
        {custom && (
          <Button variant="ghost" size="sm" onClick={() => void removeCustomWallpaper(cid).catch((e) => toastError(e))}>
            <Trash2 className="size-4" aria-hidden="true" />Remove picture
          </Button>
        )}
        <input ref={input} type="file" accept={IMAGE_MIME_TYPES.join(',')} className="hidden" aria-label="Choose a wallpaper picture"
          onChange={async (e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (!file) return;
            setBusy(true);
            try { await chooseCustomWallpaper(cid, file); }
            catch (error) { toastError(error); }
            finally { setBusy(false); }
          }} />
      </div>
      <p className="mt-3 text-[13px] text-faint">Only you see this. Bundled wallpapers follow your account to other devices; your own picture is stored on this device and is never uploaded.</p>
    </Dialog>
  );
}
