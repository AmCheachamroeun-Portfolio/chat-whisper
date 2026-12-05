'use client';

import { appCheckHeaders, auth } from '@/lib/firebase/client';
import { api, ClientError } from '@/services/api';

interface Access { url: string; expiresAt: number }

const cache = new Map<string, Access>();
const inflight = new Map<string, Promise<Access>>();

/** Membership is checked by the server for every new link. Links are reused until shortly before expiry. */
export async function getMediaUrl(mediaId: string, download = false): Promise<string> {
  const key = `${mediaId}:${download}`;
  const hit = cache.get(key);
  if (hit && hit.expiresAt - Date.now() > 60_000) return hit.url;
  let request = inflight.get(key);
  if (!request) {
    request = api<Access>(`/api/media/${mediaId}${download ? '?download=1' : ''}`).finally(() => inflight.delete(key));
    inflight.set(key, request);
  }
  const access = await request;
  cache.set(key, access);
  return access.url;
}

/** Forgets a link that stopped working, so the next request asks the server again. */
export const forgetMediaUrl = (mediaId: string) => void cache.delete(`${mediaId}:false`);

/** Small pictures held as in-memory blobs, so reopening a list does not ask the server again. */
const thumbnails = new Map<string, Promise<string>>();
const MAX_THUMBNAILS = 120;

/**
 * A small preview of a photo, for lists. The server checks membership on every request
 * and sends the picture itself, so there is no long-lived link to share or leak.
 * Rejects when the server cannot make one; callers then fall back to the full link.
 */
export function getThumbnailUrl(mediaId: string): Promise<string> {
  const held = thumbnails.get(mediaId);
  if (held) return held;
  const load = (async () => {
    const user = auth().currentUser;
    if (!user) throw new ClientError('Sign in to continue.', 'unauthenticated');
    const response = await fetch(`/api/media/${mediaId}/thumbnail`, {
      headers: { Authorization: `Bearer ${await user.getIdToken()}`, ...(await appCheckHeaders()) },
      cache: 'no-store',
    });
    if (!response.ok || !response.headers.get('content-type')?.startsWith('image/')) {
      throw new ClientError('No preview.', 'preview_unavailable');
    }
    return URL.createObjectURL(await response.blob());
  })();
  thumbnails.set(mediaId, load);
  load.catch(() => thumbnails.delete(mediaId));
  // Oldest previews are released first.
  while (thumbnails.size > MAX_THUMBNAILS) {
    const [oldest] = thumbnails.keys();
    void thumbnails.get(oldest!)?.then((url) => URL.revokeObjectURL(url), () => {});
    thumbnails.delete(oldest!);
  }
  return load;
}
