const MESSAGES: Record<string, string> = {
  'auth/invalid-credential': 'That email and password don’t match.',
  'auth/wrong-password': 'That password is incorrect.',
  'auth/user-not-found': 'That email and password don’t match.',
  'auth/email-already-in-use': 'An account already exists for that email. Sign in instead.',
  'auth/weak-password': 'Choose a stronger password.',
  'auth/invalid-email': 'Enter a valid email address.',
  'auth/user-disabled': 'This account has been disabled.',
  'auth/too-many-requests': 'Too many attempts. Wait a few minutes and try again.',
  'auth/network-request-failed': 'Check your connection and try again.',
  'auth/popup-closed-by-user': '',
  'auth/cancelled-popup-request': '',
  'auth/popup-blocked': 'Your browser blocked the sign-in window. Allow pop-ups and try again.',
  'auth/unauthorized-domain': 'This domain isn’t authorised for sign-in. See docs/SETUP.md.',
  'auth/operation-not-allowed': 'This sign-in method isn’t enabled yet. See docs/SETUP.md.',
  'auth/account-exists-with-different-credential': 'Use the sign-in method you used before.',
  'auth/requires-recent-login': 'Sign in again to continue.',
  'auth/user-mismatch': 'That is a different account.',
};

/** Returns an empty string when the person simply cancelled. */
export function authErrorMessage(error: unknown): string {
  const code = (error as { code?: string })?.code ?? '';
  return MESSAGES[code] ?? 'Something went wrong. Try again.';
}

const PLACEHOLDER_ORIGIN = 'https://same-site.invalid';

/**
 * Only same-site paths may be used as a post-sign-in destination. The check parses
 * the value the way a browser would, which drops tabs and newlines and treats
 * backslashes as slashes, so "/\t/other.example" cannot slip through.
 */
export function safeNextPath(next: string | null): string {
  const fallback = '/chats';
  if (!next || !next.startsWith('/') || /[\u0000-\u001f\\]/.test(next)) return fallback;
  try {
    const url = new URL(next, PLACEHOLDER_ORIGIN);
    if (url.origin !== PLACEHOLDER_ORIGIN || url.pathname.startsWith('//')) return fallback;
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return fallback;
  }
}
