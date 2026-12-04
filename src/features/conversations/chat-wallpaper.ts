'use client';

import { useEffect, useSyncExternalStore } from 'react';
import { create } from 'zustand';
import { localStore } from '@/features/chat/outbox';
import { compressImage } from '@/features/media/compress';
import { IMAGE_MIME_TYPES } from '@/lib/constants';
import { WALLPAPERS } from '@/lib/theme';
import { ClientError } from '@/services/api';

/** Pictures chosen as wallpapers stay on this device; only the object URL lives in memory. */
const useCustom = create<Record<string, string | null>>(() => ({}));
const loading = new Set<string>();

function replace(cid: string, image: Blob | null) {
  const previous = useCustom.getState()[cid];
  if (previous) URL.revokeObjectURL(previous);
  useCustom.setState({ [cid]: image ? URL.createObjectURL(image) : null });
}

/** Drops every held picture, so one account never sees another's after signing out. */
export function resetWallpapers() {
  Object.values(useCustom.getState()).forEach((url) => url && URL.revokeObjectURL(url));
  useCustom.setState({}, true);
  loading.clear();
}

export async function chooseCustomWallpaper(cid: string, file: File) {
  if (!(IMAGE_MIME_TYPES as readonly string[]).includes(file.type)) throw new ClientError('Use a JPEG, PNG, WebP or GIF image.');
  const { blob } = await compressImage(file);
  if (blob.size > 4 * 1024 * 1024) throw new ClientError('Choose a picture under 4 MB.');
  const store = await localStore();
  await store.saveWallpaper(cid, blob).catch(() => { throw new ClientError('This device couldn’t store the picture. It may be out of space.'); });
  replace(cid, blob);
}

export async function removeCustomWallpaper(cid: string) {
  await (await localStore()).saveWallpaper(cid, null);
  replace(cid, null);
}

export function useCustomWallpaper(cid: string): string | null {
  const url = useSyncExternalStore(useCustom.subscribe, () => useCustom.getState()[cid], () => undefined);
  useEffect(() => {
    if (url !== undefined || loading.has(cid)) return;
    loading.add(cid);
    localStore().then((store) => store.getWallpaper(cid)).then(
      (image) => { if (useCustom.getState()[cid] === undefined) replace(cid, image); },
      () => {},
    ).finally(() => loading.delete(cid));
  }, [cid, url]);
  return url ?? null;
}

/** What to paint behind one conversation: a picture on this device wins over a bundled choice. */
export function chatBackdrop(custom: string | null, bundled: string | null | undefined) {
  if (custom) return { 'data-chat-wallpaper': 'custom', style: { '--chat-image': `url("${custom}")` } as React.CSSProperties };
  if (bundled && WALLPAPERS.some((w) => w.id === bundled)) return { 'data-chat-wallpaper': bundled };
  return {};
}
