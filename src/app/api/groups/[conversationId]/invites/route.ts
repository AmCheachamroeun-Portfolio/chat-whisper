import { conversationIdSchema, inviteCreateSchema, inviteRevokeSchema } from '@/lib/validation/schemas';
import { notFound } from '@/server/errors';
import { route } from '@/server/http';
import { createInvite, listInvites, revokeInvite } from '@/server/services/invites';

type Params = { conversationId: string };

function groupId(params: Params) {
  const id = conversationIdSchema.safeParse(params.conversationId);
  if (!id.success) throw notFound();
  return id.data;
}

export const GET = route<undefined, Params>({ rateLimit: 'invite' }, ({ caller, params }) =>
  listInvites(caller.uid, groupId(params)),
);

export const POST = route<typeof inviteCreateSchema, Params>(
  { body: inviteCreateSchema, rateLimit: 'invite' },
  ({ caller, body, params }) => createInvite(caller.uid, groupId(params), body),
);

export const DELETE = route<typeof inviteRevokeSchema, Params>(
  { body: inviteRevokeSchema, rateLimit: 'invite' },
  ({ caller, body, params }) => revokeInvite(caller.uid, groupId(params), body.inviteId),
);
