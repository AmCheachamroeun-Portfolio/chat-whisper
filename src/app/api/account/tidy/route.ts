import { route } from '@/server/http';
import { scrubReadPositions } from '@/server/services/maintenance';

/** One-off housekeeping for the caller's own records. */
export const POST = route({ rateLimit: 'sync' }, ({ caller }) => scrubReadPositions(caller.uid));
