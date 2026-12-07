import { route } from '@/server/http';
import { settleProfileDefaults } from '@/server/services/profiles';

/** Fills in fields an older profile is missing. Never changes a choice already made. */
export const POST = route({ rateLimit: 'profile' }, ({ caller }) => settleProfileDefaults(caller.uid));
