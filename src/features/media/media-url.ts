'use client';

import { useCallback, useEffect, useState } from 'react';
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

export function useMediaUrl(mediaId: string, enabled = true) {
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!enabled) return;
    let live = true;
    getMediaUrl(mediaId).then(
      (u) => { if (live) { setUrl(u); setFailed(false); } },
      () => { if (live) setFailed(true); },
    );
    return () => { live = false; };
  }, [mediaId, enabled, attempt]);
  const reload = useCallback(() => {
    cache.delete(`${mediaId}:false`);
    setFailed(false);
    setAttempt((a) => a + 1);
  }, [mediaId]);
  return { url, failed, reload };
}
