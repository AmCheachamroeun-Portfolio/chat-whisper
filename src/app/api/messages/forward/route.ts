import { forwardMessageSchema } from '@/lib/validation/schemas';
import { route } from '@/server/http';
import { forwardMessage } from '@/server/services/messages';

export const POST = route({ body: forwardMessageSchema, rateLimit: 'messageAction' }, ({ caller, body }) =>
  forwardMessage(caller.uid, body),
);
