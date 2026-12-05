import 'server-only';
import { Timestamp } from 'firebase-admin/firestore';
import { ApiError } from './errors';
import { adminDb } from './firebase-admin';

/** [requests, window in seconds] per user. */
export const RATE_LIMITS = {
  profile: [20, 600],
  usernameCheck: [60, 60],
  conversation: [30, 600],
  group: [60, 600],
  messageAction: [60, 60],
  block: [30, 600],
  request: [30, 600],
  report: [10, 3600],
  mediaSign: [40, 600],
  mediaRead: [600, 600],
  account: [5, 3600],
  sync: [6, 600],
  invite: [40, 600],
  inviteJoin: [20, 600],
  push: [30, 600],
  pushNotify: [120, 60],
} as const satisfies Record<string, readonly [number, number]>;

export type RateLimitName = keyof typeof RATE_LIMITS;

/**
 * Fixed-window counter stored in Firestore, so it holds across serverless
 * instances. Costs one read and one write per call. `expiresAt` supports a TTL policy.
 */
export async function enforceRateLimit(uid: string, name: RateLimitName): Promise<void> {
  const [limit, windowSeconds] = RATE_LIMITS[name];
  const ref = adminDb().collection('rateLimits').doc(`${uid}_${name}`);
  await adminDb().runTransaction(async (tx) => {
    const data = (await tx.get(ref)).data();
    const now = Date.now();
    const fresh = !data || now - data.windowStart >= windowSeconds * 1000;
    if (!fresh && data.count >= limit) {
      throw new ApiError(429, 'Too many requests. Wait a few minutes and try again.', 'rate_limited');
    }
    tx.set(ref, {
      windowStart: fresh ? now : data.windowStart,
      count: fresh ? 1 : data.count + 1,
      expiresAt: Timestamp.fromMillis(now + windowSeconds * 2000),
    });
  });
}
