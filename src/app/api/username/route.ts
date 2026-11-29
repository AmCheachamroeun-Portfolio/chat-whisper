import { usernameSchema } from '@/lib/validation/schemas';
import { ApiError } from '@/server/errors';
import { route } from '@/server/http';
import { isUsernameAvailable } from '@/server/services/profiles';

export const GET = route({ rateLimit: 'usernameCheck' }, async ({ caller, request }) => {
  const parsed = usernameSchema.safeParse(new URL(request.url).searchParams.get('username') ?? '');
  if (!parsed.success) throw new ApiError(400, parsed.error.issues[0]!.message, 'invalid');
  return { available: await isUsernameAvailable(caller.uid, parsed.data) };
});
