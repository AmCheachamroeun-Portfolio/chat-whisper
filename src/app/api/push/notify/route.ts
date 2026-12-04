import { pushNotifySchema } from '@/lib/validation/schemas';
import { route } from '@/server/http';
import { notifyMessage } from '@/server/services/push';

export const POST = route({ body: pushNotifySchema, rateLimit: 'pushNotify' }, ({ caller, body }) =>
  notifyMessage(caller.uid, body.conversationId, body.messageId),
);
