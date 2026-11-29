/* eslint-disable @next/next/no-img-element -- Cloudinary avatars are pre-sized on upload. */
import { cn } from '@/utils/cn';

const TONES = ['#8a5a44', '#4f6b5c', '#6d5a72', '#7a6a3f', '#4e6378', '#8c4f55', '#566b43', '#5f574f'];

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
  className?: string;
}

/** Soft-square avatars are part of the ChatWhisper identity. */
export function Avatar({ name, src, seed, size = 44, online, className }: Props) {
  return (
    <span className={cn('relative inline-block shrink-0', className)} style={{ width: size, height: size }}>
      {src ? (
        <img src={src} alt="" width={size} height={size} loading="lazy" decoding="async" className="size-full rounded-[34%] object-cover" />
      ) : (
        <span
          aria-hidden="true"
          className="flex size-full items-center justify-center rounded-[34%] font-semibold text-white"
          style={{ background: toneFor(seed ?? name), fontSize: Math.round(size * 0.36) }}
        >
          {initials(name)}
        </span>
      )}
      {online && (
        <span className="absolute -right-0.5 -bottom-0.5 size-3 rounded-full border-2 border-surface bg-online">
          <span className="sr-only">Online</span>
        </span>
      )}
    </span>
  );
}
