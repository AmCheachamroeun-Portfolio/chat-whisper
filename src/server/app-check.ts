import 'server-only';
import { getAppCheck } from 'firebase-admin/app-check';
import { usingEmulators } from './env';
import { ApiError } from './errors';
import { adminApp } from './firebase-admin';

/**
 * Optional second check on API requests: that they come from the registered web app.
 * It supplements sign-in and permission checks and never replaces them. Off unless
 * APP_CHECK_ENFORCE is exactly "true".
 */
export async function verifyApp(request: Request): Promise<void> {
  if (process.env.APP_CHECK_ENFORCE !== 'true' || usingEmulators()) return;
  const refused = () => new ApiError(401, 'This request couldn’t be verified as coming from ChatWhisper. Reload and try again.', 'app_check_failed');
  const token = request.headers.get('x-firebase-appcheck');
  if (!token) throw refused();
  const verifier = getAppCheck(adminApp());
  try {
    await verifier.verifyToken(token);
  } catch {
    throw refused();
  }
}
