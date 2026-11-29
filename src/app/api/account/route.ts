import { ApiError } from '@/server/errors';
import { route } from '@/server/http';
import { deleteAccount } from '@/server/services/account';

export const maxDuration = 60;

const RECENT_SIGN_IN_SECONDS = 300;

export const DELETE = route(
  { rateLimit: 'account', verified: false, checkRevoked: true },
  ({ caller }) => {
    if (Date.now() / 1000 - caller.authTime > RECENT_SIGN_IN_SECONDS) {
      throw new ApiError(403, 'Confirm your sign-in again to delete your account.', 'reauth_required');
    }
    return deleteAccount(caller.uid);
  },
);
