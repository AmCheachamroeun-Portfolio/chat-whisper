import 'server-only';
import { after, NextResponse } from 'next/server';
import { z } from 'zod';
import { verifyApp } from './app-check';
import { ConfigurationError } from './env';
import { ApiError } from './errors';
import { adminAuth } from './firebase-admin';
import { drainMirrorRepairsOccasionally } from './mirror';
import { enforceRateLimit, type RateLimitName } from './rate-limit';

export interface Caller {
  uid: string;
  email: string;
  /** Seconds since epoch of the last interactive sign-in. */
  authTime: number;
}

interface Options<S extends z.ZodType | undefined> {
  body?: S;
  rateLimit: RateLimitName;
  /** Reject tokens from accounts that have not verified their email. Default true. */
  verified?: boolean;
  /** Also check that the token has not been revoked (extra lookup). */
  checkRevoked?: boolean;
}

const MAX_BODY_BYTES = 16 * 1024;

async function authenticate(request: Request, options: { verified: boolean; checkRevoked: boolean }): Promise<Caller> {
  const token = request.headers.get('authorization')?.match(/^Bearer (.+)$/)?.[1];
  if (!token) throw new ApiError(401, 'Sign in to continue.', 'unauthenticated');
  const auth = adminAuth();
  let decoded;
  try {
    decoded = await auth.verifyIdToken(token, options.checkRevoked);
  } catch {
    throw new ApiError(401, 'Your session has expired. Sign in again.', 'unauthenticated');
  }
  if (options.verified && !decoded.email_verified) {
    throw new ApiError(403, 'Verify your email address first.', 'email_unverified');
  }
  return { uid: decoded.uid, email: decoded.email ?? '', authTime: decoded.auth_time };
}

function errorResponse(error: unknown, path: string) {
  if (error instanceof ApiError) {
    return NextResponse.json({ error: error.message, code: error.code }, { status: error.status });
  }
  if (error instanceof ConfigurationError) {
    console.error(`[config] ${path}: ${error.message}`);
    return NextResponse.json(
      { error: 'This feature is not configured on the server yet. See docs/SETUP.md.', code: 'not_configured' },
      { status: 503 },
    );
  }
  // Log the type only: messages may contain user content or identifiers.
  console.error(`[api] ${path} failed: ${error instanceof Error ? error.name : typeof error}`);
  if (process.env.NODE_ENV !== 'production') console.error(error);
  return NextResponse.json({ error: 'Something went wrong. Try again.', code: 'internal' }, { status: 500 });
}

/** Small housekeeping that runs once the response has been sent. */
function afterResponse() {
  try {
    after(() => drainMirrorRepairsOccasionally());
  } catch {
    // Outside a request, as in tests, there is no "afterwards".
  }
}

type Context<P> = { params: Promise<P> };

/** Wraps a route handler with authentication, rate limiting, validation and safe errors. */
export function route<S extends z.ZodType | undefined = undefined, P = Record<string, never>>(
  options: Options<S>,
  handler: (input: {
    caller: Caller;
    body: S extends z.ZodType ? z.output<S> : undefined;
    params: P;
    request: Request;
  }) => Promise<unknown>,
) {
  return async (request: Request, context: Context<P>) => {
    const path = new URL(request.url).pathname;
    try {
      await verifyApp(request);
      const caller = await authenticate(request, {
        verified: options.verified ?? true,
        checkRevoked: options.checkRevoked ?? false,
      });
      let body: unknown;
      if (options.body) {
        const text = await request.text();
        if (text.length > MAX_BODY_BYTES) throw new ApiError(413, 'Request is too large.');
        let json: unknown;
        try {
          json = JSON.parse(text);
        } catch {
          throw new ApiError(400, 'Invalid request.', 'invalid');
        }
        const parsed = options.body.safeParse(json);
        if (!parsed.success) {
          throw new ApiError(400, parsed.error.issues[0]?.message ?? 'Invalid request.', 'invalid');
        }
        body = parsed.data;
      }
      await enforceRateLimit(caller.uid, options.rateLimit);
      const result = await handler({
        caller,
        body: body as never,
        params: await context.params,
        request,
      });
      afterResponse();
      // A handler may return a finished response, such as an image.
      if (result instanceof Response) return result;
      return NextResponse.json(result ?? { ok: true });
    } catch (error) {
      return errorResponse(error, path);
    }
  };
}
