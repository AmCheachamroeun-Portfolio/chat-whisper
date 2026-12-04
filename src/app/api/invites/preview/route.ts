import { inviteCodeBodySchema } from '@/lib/validation/schemas';
import { route } from '@/server/http';
import { previewInvite } from '@/server/services/invites';

export const POST = route({ body: inviteCodeBodySchema, rateLimit: 'inviteJoin' }, ({ caller, body }) =>
  previewInvite(caller.uid, body.code),
);
