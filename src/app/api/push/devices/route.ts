import { pushDeviceSchema } from '@/lib/validation/schemas';
import { route } from '@/server/http';
import { registerDevice, removeDevice } from '@/server/services/push';

export const POST = route({ body: pushDeviceSchema, rateLimit: 'push' }, ({ caller, body }) =>
  registerDevice(caller.uid, body.fid),
);

export const DELETE = route({ body: pushDeviceSchema, rateLimit: 'push' }, ({ caller, body }) =>
  removeDevice(caller.uid, body.fid),
);
