'use client';

import { Pause, Play } from 'lucide-react';
import { useRef, useState } from 'react';
import { Spinner } from '@/components/ui/spinner';
import { formatDuration } from '@/utils/format';
import { cn } from '@/utils/cn';

/** A decorative bar pattern seeded by ID; the filled portion shows real playback progress. */
export const barsFor = (seed: string, count = 32) => {
  let h = 2166136261;
  return Array.from({ length: count }, (_, i) => {
    h = Math.imul(h ^ seed.charCodeAt(i % seed.length), 16777619) >>> 0;
    return 0.22 + (h % 1000) / 1280;
  });
};

export function VoicePlayer({ seed, duration, mime, resolveSrc }: {
  seed: string;
  /** Used to tell people early when this browser cannot play the recording's format. */
  mime?: string;
  duration: number;
  resolveSrc: () => Promise<string>;
}) {
  const audio = useRef<HTMLAudioElement>(null);
  const [src, setSrc] = useState<string>();
  const [playing, setPlaying] = useState(false);
  const [busy, setBusy] = useState(false);
  const [time, setTime] = useState(0);
  const [error, setError] = useState<'failed' | 'format' | null>(null);
  const progress = duration ? Math.min(1, time / duration) : 0;

  const toggle = async () => {
    const el = audio.current!;
    if (playing) return el.pause();
    setError(null);
    if (mime && !el.canPlayType(mime)) return setError('format');
    setBusy(true);
    try {
      const url = await resolveSrc();
      if (url !== src) { el.src = url; setSrc(url); }
      await el.play();
    } catch {
      setError('failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="w-64 max-w-full">
      <div className="flex items-center gap-2.5 py-0.5">
        <button type="button" onClick={toggle} aria-label={playing ? 'Pause voice message' : 'Play voice message'} className="flex size-10 shrink-0 items-center justify-center rounded-full bg-accent text-accent-ink transition-transform active:scale-95">
          {busy ? <Spinner /> : playing ? <Pause className="size-4 fill-current" /> : <Play className="ml-0.5 size-4 fill-current" />}
        </button>
        <div className="relative h-8 min-w-0 flex-1">
          <div aria-hidden="true" className="flex h-full items-center gap-[2px]">
            {barsFor(seed).map((h, i, all) => (
              <span key={i} className={cn('w-full rounded-full', i / all.length < progress ? 'bg-accent' : 'bg-line-strong')} style={{ height: `${h * 100}%` }} />
            ))}
          </div>
          <input
            type="range" min={0} max={duration || 1} step={0.1} value={Math.min(time, duration || 1)} aria-label="Playback position"
            aria-valuetext={`${formatDuration(time)} of ${formatDuration(duration)}`}
            onChange={(e) => { const t = Number(e.target.value); setTime(t); if (src) audio.current!.currentTime = t; }}
            className="absolute inset-0 w-full cursor-pointer opacity-0 focus-visible:opacity-60"
          />
        </div>
        <span className="w-9 shrink-0 text-right text-[12px] text-muted tabular-nums">{formatDuration(playing || time ? time : duration)}</span>
      </div>
      {error && <p role="alert" className="text-[12px] text-danger">{error === 'format' ? 'This browser can’t play this kind of recording. Try another browser.' : 'This recording couldn’t be played.'}</p>}
      <audio
        ref={audio} preload="none"
        onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)}
        onTimeUpdate={(e) => setTime(e.currentTarget.currentTime)}
        onEnded={() => { setPlaying(false); setTime(0); }}
        onError={() => { if (src) { setError('failed'); setSrc(undefined); } }}
      />
    </div>
  );
}
