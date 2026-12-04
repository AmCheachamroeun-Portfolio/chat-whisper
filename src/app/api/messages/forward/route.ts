import { forwardMessageSchema } from '@/lib/validation/schemas';
import { route } from '@/server/http';
import { forwardMessage } from '@/server/services/messages';
import { notifyMessage } from '@/server/services/push';

export const POST = route({ body: forwardMessageSchema, rateLimit: 'messageAction' }, async ({ caller, body }) => {
  await forwardMessage(caller.uid, body);
  // Notifications are a courtesy: failing to send one never fails the forward.
  await Promise.allSettled(body.targets.map((t) => notifyMessage(caller.uid, t.conversationId, t.messageId)));
});
