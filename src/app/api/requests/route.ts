import { requestSchema } from '@/lib/validation/schemas';
import { route } from '@/server/http';
import { acceptRequest, cancelRequest, declineRequest, sendRequest } from '@/server/services/requests';

export const POST = route({ body: requestSchema, rateLimit: 'request' }, async ({ caller, body }) => {
  switch (body.action) {
    case 'send': return sendRequest(caller.uid, body.userId, body.note);
    case 'accept': return acceptRequest(caller.uid, body.userId);
    case 'decline': await declineRequest(caller.uid, body.userId); return { ok: true };
    case 'cancel': await cancelRequest(caller.uid, body.userId); return { ok: true };
  }
});
