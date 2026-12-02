import { pinMessageSchema } from '@/lib/validation/schemas';
import { route } from '@/server/http';
import { setPinned } from '@/server/services/messages';

export const POST = route({ body: pinMessageSchema, rateLimit: 'messageAction' }, ({ caller, body }) =>
  setPinned(caller.uid, body.conversationId, body.messageId, body.pinned),
);
