/* eslint-disable @next/next/no-img-element -- Cloudinary avatars are pre-sized on upload. */
import { Bookmark } from 'lucide-react';
import { cn } from '@/utils/cn';

const TONES = ['#3d689c', '#3f7470', '#66619f', '#566b8c', '#82597c', '#37718c', '#5f6f52', '#6e5f8f'];

const initials = (name: string) =>
  name.trim().split(/\s+/).slice(0, 2).map((part) => Array.from(part)[0] ?? '').join('').toUpperCase() || '?';

const toneFor = (seed: string) =>
  TONES[[...seed].reduce((sum, c) => (sum * 31 + c.charCodeAt(0)) >>> 0, 7) % TONES.length]!;

interface Props {
  name: string;
  src?: string | null;
  seed?: string;
  size?: number;
  online?: boolean;
  /** The private "Saved Messages" conversation shows a bookmark instead of initials. */
  saved?: boolean;
  className?: string;
}

/** Soft-square avatars are part of the ChatWhisper identity. */
export function Avatar({ name, src, seed, size = 44, online, saved, className }: Props) {
  return (
    <span className={cn('relative inline-block shrink-0', className)} style={{ width: size, height: size }}>
      {saved ? (
        <span aria-hidden="true" className="flex size-full items-center justify-center rounded-[34%] bg-accent text-accent-ink shadow-[inset_0_1px_0_rgb(255_255_255/0.22)]">
          <Bookmark style={{ width: size * 0.42, height: size * 0.42 }} strokeWidth={2} fill="currentColor" />
        </span>
      ) : src ? (
        <img src={src} alt="" width={size} height={size} loading="lazy" decoding="async" className="size-full rounded-[34%] object-cover" />
      ) : (
        <span
          aria-hidden="true"
          className="flex size-full items-center justify-center rounded-[34%] font-semibold text-white shadow-[inset_0_1px_0_rgb(255_255_255/0.18)]"
          style={{
            background: `linear-gradient(165deg, color-mix(in srgb, ${toneFor(seed ?? name)} 82%, white), ${toneFor(seed ?? name)} 70%)`,
            fontSize: Math.round(size * 0.35),
          }}
        >
          {initials(name)}
        </span>
      )}
      {online && (
        <span className="avatar-dot absolute -right-0.5 -bottom-0.5 size-3 rounded-full border-2 border-surface bg-online">
          <span className="sr-only">Online</span>
        </span>
      )}
    </span>
  );
}
