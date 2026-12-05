import { reportSchema } from '@/lib/validation/schemas';
import { route } from '@/server/http';
import { fileReport } from '@/server/services/reports';

export const POST = route({ body: reportSchema, rateLimit: 'report' }, ({ caller, body }) => fileReport(caller.uid, body));
