'use client';

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';

/**
 * Where attachment links come from. The app asks the server (which checks
 * membership); the guest demo hands back files held in the page.
 */
export interface MediaSource {
  url: (mediaId: string, download?: boolean) => Promise<string>;
  forget: (mediaId: string) => void;
  autoLoadImages: boolean;
}

const unavailable: MediaSource = {
  url: () => Promise.reject(new Error('No media source')),
  forget: () => {},
  autoLoadImages: false,
};

const Context = createContext<MediaSource>(unavailable);

export function MediaProvider({ source, children }: { source: MediaSource; children: ReactNode }) {
  return <Context.Provider value={source}>{children}</Context.Provider>;
}

export const useMediaSource = () => useContext(Context);

export function useMediaUrl(mediaId: string, enabled = true) {
  const { url: resolve, forget } = useMediaSource();
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!enabled) return;
    let live = true;
    resolve(mediaId).then(
      (u) => { if (live) { setUrl(u); setFailed(false); } },
      () => { if (live) setFailed(true); },
    );
    return () => { live = false; };
  }, [mediaId, enabled, attempt, resolve]);
  const reload = useCallback(() => {
    forget(mediaId);
    setFailed(false);
    setAttempt((a) => a + 1);
  }, [mediaId, forget]);
  return { url, failed, reload };
}
