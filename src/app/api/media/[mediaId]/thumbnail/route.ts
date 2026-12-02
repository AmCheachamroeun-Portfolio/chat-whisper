import { idSchema } from '@/lib/validation/schemas';
import { notFound } from '@/server/errors';
import { route } from '@/server/http';
import { thumbnailMedia } from '@/server/services/media';

export const GET = route<undefined, { mediaId: string }>({ rateLimit: 'mediaRead' }, ({ caller, params }) => {
  const id = idSchema.safeParse(params.mediaId);
  if (!id.success) throw notFound();
  return thumbnailMedia(caller.uid, id.data);
});
