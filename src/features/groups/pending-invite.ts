import { inviteCodeSchema } from '@/lib/validation/schemas';

/**
 * An invite link keeps its code after the "#", which browsers never send to a
 * server. While someone signs in it is held in this tab only.
 */
const KEY = 'cw:invite';

const valid = (code: string | null | undefined) => (code && inviteCodeSchema.safeParse(code).success ? code : null);

export function pendingInvite(): string | null {
  try { return valid(sessionStorage.getItem(KEY)); } catch { return null; }
}

export function keepInvite(code: string | null) {
  try {
    if (code) sessionStorage.setItem(KEY, code);
    else sessionStorage.removeItem(KEY);
  } catch { /* storage refused: the link has to be opened again after signing in */ }
}

/** The code in the address if there is one, otherwise the one held from before. */
export const inviteFromAddress = (hash: string) => valid(hash.replace(/^#/, '')) ?? pendingInvite();

export const inviteLink = (origin: string, code: string) => `${origin}/invite#${code}`;
