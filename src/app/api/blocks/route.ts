import { directConversationId } from '@/lib/constants';
import { blockSchema } from '@/lib/validation/schemas';
import { ApiError } from '@/server/errors';
import { route } from '@/server/http';
import { setBlocked } from '@/server/services/account';

export const POST = route({ body: blockSchema, rateLimit: 'block' }, ({ caller, body }) => {
  if (body.userId === caller.uid) throw new ApiError(400, "You can't block yourself.", 'invalid');
  return setBlocked(caller.uid, body.userId, body.blocked, directConversationId(caller.uid, body.userId));
});
