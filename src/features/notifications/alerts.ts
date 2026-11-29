import type { LastMessage } from '@/types/models';

export interface Seen { lastMessageId: string }

export interface AlertCandidate {
  conversationId: string;
  lastMessage: LastMessage | null;
  lastActivityAt: number;
  muted: boolean;
}

/**
 * Decides which conversation changes deserve an alert. `seen` is updated in place.
 * Nothing older than `since` alerts, so opening the app never replays history.
 */
export function newAlerts(
  candidates: AlertCandidate[],
  seen: Map<string, string>,
  context: { uid: string; since: number; viewing: string | null },
): AlertCandidate[] {
  return candidates.filter((c) => {
    const last = c.lastMessage;
    if (!last) return false;
    const known = seen.get(c.conversationId);
    seen.set(c.conversationId, last.id);
    return known !== last.id
      && c.lastActivityAt > context.since
      && last.senderId !== context.uid
      && last.type !== 'system'
      && !c.muted
      && c.conversationId !== context.viewing;
  });
}
