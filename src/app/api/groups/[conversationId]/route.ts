import { conversationIdSchema, groupActionSchema } from '@/lib/validation/schemas';
import { notFound } from '@/server/errors';
import { route } from '@/server/http';
import { groupAction } from '@/server/services/groups';

export const POST = route<typeof groupActionSchema, { conversationId: string }>(
  { body: groupActionSchema, rateLimit: 'group' },
  ({ caller, body, params }) => {
    const id = conversationIdSchema.safeParse(params.conversationId);
    if (!id.success) throw notFound();
    return groupAction(caller.uid, id.data, body);
  },
);
