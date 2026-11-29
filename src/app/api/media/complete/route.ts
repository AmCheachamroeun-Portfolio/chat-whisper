import { mediaCompleteSchema } from '@/lib/validation/schemas';
import { route } from '@/server/http';
import { completeUpload } from '@/server/services/media';

export const POST = route({ body: mediaCompleteSchema, rateLimit: 'mediaSign' }, ({ caller, body }) =>
  completeUpload(caller.uid, body.mediaId),
);
