import { route } from '@/server/http';
import { repairMirror } from '@/server/services/conversations';

export const POST = route({ rateLimit: 'sync' }, ({ caller }) => repairMirror(caller.uid));
