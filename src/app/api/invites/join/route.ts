import { inviteCodeBodySchema } from '@/lib/validation/schemas';
import { route } from '@/server/http';
import { joinByInvite } from '@/server/services/invites';

export const POST = route({ body: inviteCodeBodySchema, rateLimit: 'inviteJoin' }, ({ caller, body }) =>
  joinByInvite(caller.uid, body.code),
);
