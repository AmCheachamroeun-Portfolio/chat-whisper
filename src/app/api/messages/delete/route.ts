import { deleteMessageSchema } from '@/lib/validation/schemas';
import { route } from '@/server/http';
import { deleteMessage } from '@/server/services/messages';

export const POST = route({ body: deleteMessageSchema, rateLimit: 'messageAction' }, ({ caller, body }) =>
  deleteMessage(caller.uid, body.conversationId, body.messageId),
);
