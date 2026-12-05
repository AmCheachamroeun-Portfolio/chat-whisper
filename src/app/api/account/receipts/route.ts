import { route } from '@/server/http';
import { removeReceipts } from '@/server/services/maintenance';

/** Clears the caller's shared read marks after they turn read receipts off. */
export const POST = route({ rateLimit: 'sync' }, ({ caller }) => removeReceipts(caller.uid));
