import { idSchema } from '@/lib/validation/schemas';
import { notFound } from '@/server/errors';
import { route } from '@/server/http';
import { accessMedia } from '@/server/services/media';

export const GET = route<undefined, { mediaId: string }>({ rateLimit: 'mediaRead' }, ({ caller, params, request }) => {
  const id = idSchema.safeParse(params.mediaId);
  if (!id.success) throw notFound();
  return accessMedia(caller.uid, id.data, new URL(request.url).searchParams.get('download') === '1');
});
