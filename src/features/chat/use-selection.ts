'use client';

import { useCallback, useMemo, useState } from 'react';
import { LIMITS } from '@/lib/constants';
import type { Message, PublicProfile } from '@/types/models';
import { displayNameOf } from '@/features/profile/names';
import { formatDayLabel, formatTime } from '@/utils/format';

/** Which messages are selected for a bulk action. null means not selecting. */
export function useSelection(messages: Message[]) {
  const [ids, setIds] = useState<ReadonlySet<string> | null>(null);
  const selected = useMemo(() => (ids ? messages.filter((m) => ids.has(m.id)) : []), [ids, messages]);
  const start = useCallback((m: Message) => setIds(new Set([m.id])), []);
  const stop = useCallback(() => setIds(null), []);
  const toggle = useCallback((m: Message) => setIds((current) => {
    const next = new Set(current ?? []);
    if (next.has(m.id)) next.delete(m.id);
    else if (next.size < LIMITS.selection) next.add(m.id);
    return next;
  }), []);
  return { ids, selected, start, stop, toggle };
}

/** Selected messages as text, oldest first, each saying who wrote it and when. */
export function transcript(messages: Message[], profiles: Record<string, PublicProfile | null>, uid: string): string {
  return messages
    .filter((m) => !m.deletedAt && m.text)
    .map((m) => `[${formatDayLabel(m.createdAt)}, ${formatTime(m.createdAt)}] ${m.senderId === uid ? 'Me' : displayNameOf(profiles[m.senderId])}: ${m.text}`)
    .join('\n');
}
