import type { AppNotification, ContactRequest } from '@/types/models';

/**
 * How you stand with one other person, from what your own screens already know.
 * Saving someone is private to you and says nothing to them. A request is what they are told about.
 */
export type Relation = 'self' | 'blocked' | 'incoming' | 'outgoing' | 'connected' | 'saved' | 'none';

export function relationOf(input: {
  self: boolean;
  blocked: boolean;
  /** They sent you a request that is still waiting. */
  incoming: boolean;
  /** You sent them a request that is still waiting. */
  outgoing: boolean;
  /** You saved them, or a request between you was accepted. */
  saved: boolean;
  /** Made by an accepted request. */
  connected: boolean;
}): Relation {
  if (input.self) return 'self';
  if (input.blocked) return 'blocked';
  if (input.incoming) return 'incoming';
  if (input.outgoing) return 'outgoing';
  if (input.saved && input.connected) return 'connected';
  if (input.saved) return 'saved';
  return 'none';
}

/** The short status shown beside a person, or null when there is nothing to say. */
export function relationLabel(relation: Relation): string | null {
  switch (relation) {
    case 'incoming': return 'Sent you a request';
    case 'outgoing': return 'Request pending';
    case 'connected': return 'Connected';
    case 'saved': return 'In your contacts';
    default: return null;
  }
}

/** Whether asking them to connect still makes sense. Not while one is waiting either way, or once connected. */
export const canRequest = (relation: Relation) => relation === 'none' || relation === 'saved';

/** Explains, in one line, what the two kinds of action do. */
export const SAVE_CAPTION = (name: string) => `Kept privately in your list. ${name} isn’t told.`;
export const REQUEST_CAPTION = (name: string) => `${name} is notified and can accept or decline. Accepting connects you both.`;

/** What a received request's notification should say about where it stands. */
export function requestStatus(
  notification: Pick<AppNotification, 'outcome'>,
  incoming: Pick<ContactRequest, 'from'>[],
  from: string,
): 'waiting' | 'accepted' | 'declined' | 'cancelled' | 'closed' {
  // The live list is the truth for "waiting"; the stored outcome explains how it ended.
  if (incoming.some((r) => r.from === from)) return 'waiting';
  return notification.outcome ?? 'closed';
}

/** Senders not seen before, remembering them. Call once per change of the list. */
export function newIncoming(known: Set<string>, incoming: Pick<ContactRequest, 'from'>[]): string[] {
  const fresh = incoming.map((r) => r.from).filter((id) => !known.has(id));
  incoming.forEach((r) => known.add(r.from));
  return fresh;
}
