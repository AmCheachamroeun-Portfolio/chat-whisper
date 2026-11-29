import { mediaSignSchema } from '@/lib/validation/schemas';
import { route } from '@/server/http';
import { signUpload } from '@/server/services/media';

export const POST = route({ body: mediaSignSchema, rateLimit: 'mediaSign' }, ({ caller, body }) =>
  signUpload(caller.uid, body),
);
