import { directConversationSchema } from '@/lib/validation/schemas';
import { route } from '@/server/http';
import { openDirectConversation } from '@/server/services/conversations';

export const POST = route({ body: directConversationSchema, rateLimit: 'conversation' }, ({ caller, body }) =>
  openDirectConversation(caller.uid, body.peerId),
);
