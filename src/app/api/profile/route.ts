import { createProfileSchema, updateProfileSchema } from '@/lib/validation/schemas';
import { route } from '@/server/http';
import { createProfile, updateProfile } from '@/server/services/profiles';

export const POST = route({ body: createProfileSchema, rateLimit: 'profile' }, ({ caller, body }) =>
  createProfile(caller.uid, caller.email, body),
);

export const PATCH = route({ body: updateProfileSchema, rateLimit: 'profile' }, ({ caller, body }) =>
  updateProfile(caller.uid, body),
);
