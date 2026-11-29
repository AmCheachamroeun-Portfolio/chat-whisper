import { createGroupSchema } from '@/lib/validation/schemas';
import { route } from '@/server/http';
import { createGroup } from '@/server/services/groups';

export const POST = route({ body: createGroupSchema, rateLimit: 'conversation' }, ({ caller, body }) =>
  createGroup(caller.uid, body),
);
