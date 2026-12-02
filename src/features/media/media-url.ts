'use client';

import { api } from '@/services/api';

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
