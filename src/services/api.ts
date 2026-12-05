import { appCheckHeaders, auth } from '@/lib/firebase/client';

/** An error whose message is safe and meaningful to show to the user. */
export class ClientError extends Error {
  constructor(message: string, public readonly code = 'client_error') {
    super(message);
    this.name = 'ClientError';
  }
}

export async function api<T = { ok: true }>(
  path: string,
  options: { method?: 'GET' | 'POST' | 'PATCH' | 'DELETE'; body?: unknown; signal?: AbortSignal; keepalive?: boolean } = {},
): Promise<T> {
  const user = auth().currentUser;
  if (!user) throw new ClientError('Sign in to continue.', 'unauthenticated');
  let response: Response;
  try {
    response = await fetch(path, {
      method: options.method ?? (options.body ? 'POST' : 'GET'),
      headers: {
        Authorization: `Bearer ${await user.getIdToken()}`,
        ...(await appCheckHeaders()),
        ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: options.body ? JSON.stringify(options.body) : undefined,
      cache: 'no-store',
      signal: options.signal,
      // Lets a small request finish even if the page is closed straight after it starts.
      keepalive: options.keepalive,
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error;
    throw new ClientError("You're offline or the server can't be reached.", 'network');
  }
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new ClientError(data?.error ?? 'Something went wrong. Try again.', data?.code);
  return data as T;
}
