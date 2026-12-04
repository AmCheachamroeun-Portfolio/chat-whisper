import { ApiError } from '@/server/errors';
import { route } from '@/server/http';
import { signOutEverywhere } from '@/server/services/account';

const RECENT_SIGN_IN_SECONDS = 300;

export const DELETE = route({ rateLimit: 'account', verified: false, checkRevoked: true }, ({ caller }) => {
  if (Date.now() / 1000 - caller.authTime > RECENT_SIGN_IN_SECONDS) {
    throw new ApiError(403, 'Confirm your sign-in again to sign out everywhere.', 'reauth_required');
  }
  return signOutEverywhere(caller.uid);
});
