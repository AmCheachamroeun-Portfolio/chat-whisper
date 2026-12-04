'use client';

import { Download, Play, VideoOff } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Spinner } from '@/components/ui/spinner';
import { toastError } from '@/stores/toast';
import type { Attachment } from '@/types/models';
import { formatBytes, formatDuration } from '@/utils/format';
import { useMediaSource, useMediaUrl } from './media-context';

/**
 * A video is only fetched when someone presses play: before that, at most a small
 * still frame is loaded, and only once it is near the screen.
 */
export function VideoAttachment({ attachment, className }: { attachment: Attachment; className?: string }) {
  const { url: resolve, thumbnail, autoLoadImages, forget } = useMediaSource();
  const holder = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  const [source, setSource] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const still = useMediaUrl(attachment.mediaId, near && autoLoadImages && !!thumbnail && !source, true);
  // Without a preview service the "still" would be the whole video, so none is shown.
  const poster = thumbnail ? still.url : null;

  useEffect(() => {
    const observer = new IntersectionObserver(([entry]) => { if (entry?.isIntersecting) { setNear(true); observer.disconnect(); } }, { rootMargin: '300px' });
    observer.observe(holder.current!);
    return () => observer.disconnect();
  }, []);

  const play = async () => {
    setBusy(true);
    setFailed(false);
    try { setSource(await resolve(attachment.mediaId)); }
    catch (e) { setFailed(true); toastError(e, "That video isn't available."); }
    finally { setBusy(false); }
  };

  const download = async () => {
    try {
      const link = document.createElement('a');
      link.href = await resolve(attachment.mediaId, true);
      link.rel = 'noopener';
      link.download = attachment.name;
      link.click();
    } catch (e) { toastError(e, "Couldn't download that video."); }
  };

  const ratio = attachment.width && attachment.height ? attachment.width / attachment.height : 16 / 9;
  return (
    <div ref={holder} className={className ?? 'relative block w-80 max-w-full overflow-hidden rounded-[15px] bg-[#0b0f18]'}
      style={className ? undefined : { aspectRatio: Math.min(1.9, Math.max(0.7, ratio)) }}>
      {source && !failed ? (
        <video src={source} controls autoPlay playsInline className="absolute inset-0 size-full object-contain" aria-label={attachment.name}
          onError={() => { forget(attachment.mediaId); setSource(null); setFailed(true); }} />
      ) : (
        <>
          {poster && (
            // eslint-disable-next-line @next/next/no-img-element -- in-memory preview or short-lived link
            <img src={poster} alt="" className="absolute inset-0 size-full object-cover opacity-85" />
          )}
          <button type="button" onClick={() => void play()} aria-label={`Play video ${attachment.name}`}
            className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-[12.5px] text-white">
            <span className="flex size-13 items-center justify-center rounded-full bg-black/55 ring-1 ring-white/25">
              {busy ? <Spinner /> : failed ? <VideoOff className="size-5" /> : <Play className="ml-0.5 size-5 fill-current" />}
            </span>
            {failed && <span className="rounded-full bg-black/60 px-2.5 py-1">Couldn’t play here. Tap to retry or download.</span>}
          </button>
          <span className="pointer-events-none absolute bottom-2 left-2 rounded-full bg-black/60 px-2 py-0.5 text-[11.5px] text-white tabular-nums">
            {attachment.duration ? formatDuration(attachment.duration) : formatBytes(attachment.size)}
          </span>
        </>
      )}
      {failed && (
        <button type="button" onClick={() => void download()} aria-label={`Download ${attachment.name}`}
          className="absolute top-2 right-2 flex size-9 items-center justify-center rounded-full bg-black/60 text-white">
          <Download className="size-4" />
        </button>
      )}
    </div>
  );
}
