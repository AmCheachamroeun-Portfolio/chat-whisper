'use client';

import { Pin, PinOff } from 'lucide-react';
import { useState } from 'react';
import { IconButton } from '@/components/ui/button';
import { displayNameOf } from '@/features/profile/names';
import { DELETED_PREVIEW } from '@/lib/constants';
import type { Message, PublicProfile } from '@/types/models';
import { previewText } from './model';

/**
 * One compact strip under the header. Selecting it shows that message in the chat
 * and moves to the next pin, so a few pins stay reachable without taking room.
 */
export function PinnedBar({ pinned, profiles, canUnpin, onShow, onUnpin }: {
  /** Newest pin first. Deleted messages are left out by the caller. */
  pinned: Message[];
  profiles: Record<string, PublicProfile | null>;
  canUnpin: boolean;
  onShow: (message: Message) => void;
  onUnpin: (message: Message) => void;
}) {
  const [index, setIndex] = useState(0);
  if (pinned.length === 0) return null;
  const current = pinned[index % pinned.length]!;
  const text = current.deletedAt ? DELETED_PREVIEW : previewText(current.type, current.text, current.attachment?.name);
  const label = pinned.length > 1 ? `Pinned message ${(index % pinned.length) + 1} of ${pinned.length}` : 'Pinned message';

  return (
    <div className="glass-strong animate-rise mx-2 mt-1.5 flex items-center gap-1 rounded-[17px] py-1 pr-1 pl-3 md:mt-0">
      <Pin className="size-4 shrink-0 text-accent-text" aria-hidden="true" strokeWidth={2} />
      <button type="button" className="min-w-0 flex-1 rounded-[12px] px-2 py-1 text-left hover:bg-hover"
        onClick={() => { onShow(current); setIndex((i) => (i + 1) % pinned.length); }}>
        <span className="block text-[11.5px] leading-4 font-semibold text-accent-text">
          {label} <span className="font-normal text-faint">· {displayNameOf(profiles[current.senderId])}</span>
        </span>
        <span className="block truncate text-[13.5px] leading-5">{text}</span>
        <span className="sr-only">Show in conversation</span>
      </button>
      {canUnpin && (
        <IconButton label="Unpin this message" className="!size-9" onClick={() => onUnpin(current)}>
          <PinOff className="size-[17px]" strokeWidth={1.75} />
        </IconButton>
      )}
    </div>
  );
}
