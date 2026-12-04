'use client';

import { BellOff } from 'lucide-react';
import { Dialog } from '@/components/ui/dialog';

const HOUR = 3_600_000;
export const MUTE_CHOICES: ReadonlyArray<{ label: string; ms: number | null }> = [
  { label: 'For 1 hour', ms: HOUR },
  { label: 'For 8 hours', ms: 8 * HOUR },
  { label: 'For 1 week', ms: 7 * 24 * HOUR },
  { label: 'Until I turn it back on', ms: null },
];

/** The two stored fields for a mute of the given length. */
export const mutePatch = (ms: number | null, now = Date.now()) =>
  (ms === null ? { muted: true, mutedUntil: null } : { muted: false, mutedUntil: now + ms });

export const UNMUTE = { muted: false, mutedUntil: null } as const;

export function MuteDialog({ title, onPick, onClose }: {
  title: string;
  onPick: (patch: ReturnType<typeof mutePatch>) => void;
  onClose: () => void;
}) {
  return (
    <Dialog open onClose={onClose} title={`Mute ${title}`}>
      <p className="mb-2 text-[13.5px] text-faint">Muted conversations send no alerts or push notifications. Unread counts still update.</p>
      <ul>
        {MUTE_CHOICES.map((choice) => (
          <li key={choice.label}>
            <button type="button" className="flex min-h-12 w-full items-center gap-3 rounded-control px-2 text-left text-[14.5px] hover:bg-hover"
              onClick={() => { onPick(mutePatch(choice.ms)); onClose(); }}>
              <BellOff className="size-[18px] text-accent-text" strokeWidth={1.7} aria-hidden="true" />{choice.label}
            </button>
          </li>
        ))}
      </ul>
    </Dialog>
  );
}
