import { inviteCodeSchema } from '@/lib/validation/schemas';

/**
 * An invite link keeps its code after the "#", which browsers never send to a
 * server. While someone signs in it is held on this device for a short while,
 * because confirming an email address often continues in a new tab.
 */
const KEY = 'cw:invite';
export const PENDING_INVITE_MS = 2 * 3_600_000;

const valid = (code: string | null | undefined) => (code && inviteCodeSchema.safeParse(code).success ? code : null);

export function pendingInvite(now = Date.now()): string | null {
  try {
    const held = JSON.parse(localStorage.getItem(KEY) ?? 'null') as { code?: string; at?: number } | null;
    if (!held || !(now - Number(held.at) < PENDING_INVITE_MS)) {
      if (held) localStorage.removeItem(KEY);
      return null;
    }
    return valid(held.code);
  } catch {
    return null;
  }
}

export function keepInvite(code: string | null, now = Date.now()) {
  try {
    if (!code) localStorage.removeItem(KEY);
    // Reading it again does not extend how long it is kept.
    else if (pendingInvite(now) !== code) localStorage.setItem(KEY, JSON.stringify({ code, at: now }));
  } catch { /* storage refused: the link has to be opened again after signing in */ }
}

/** The code in the address if there is one, otherwise the one held from before. */
export const inviteFromAddress = (hash: string) => valid(hash.replace(/^#/, '')) ?? pendingInvite();

export const inviteLink = (origin: string, code: string) => `${origin}/invite#${code}`;
