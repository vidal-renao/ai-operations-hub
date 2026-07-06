import { createHmac, timingSafeEqual } from 'node:crypto';

/** Max clock skew between pg_cron's timestamp and our clock (anti-replay window). */
export const CRON_MAX_SKEW_SECONDS = 30;

/**
 * Verifies the pg_cron request signature.
 *
 * The cron job (migration 007) sends:
 *   x-cron-timestamp: epoch seconds as text
 *   x-cron-signature: hex(HMAC-SHA256(timestamp, CRON_SECRET))
 *
 * Rejects when the timestamp is outside ±CRON_MAX_SKEW_SECONDS (replay) or the
 * signature does not validate. Comparison is constant-time (timingSafeEqual).
 * The legacy static `Authorization: Bearer` header is intentionally ignored —
 * HMAC over a timestamp supersedes it (a captured request expires in 30s).
 */
export function verifyCronRequest(
  headers: { get(name: string): string | null },
  secret: string | undefined,
  nowSeconds: number = Math.floor(Date.now() / 1000),
): boolean {
  if (!secret) return false;

  const ts = headers.get('x-cron-timestamp');
  const sig = headers.get('x-cron-signature');
  if (!ts || !sig || !/^\d+$/.test(ts)) return false;

  if (Math.abs(nowSeconds - Number(ts)) > CRON_MAX_SKEW_SECONDS) return false;

  const expected = createHmac('sha256', secret).update(ts).digest('hex');
  const sigBuf = Buffer.from(sig, 'utf8');
  const expectedBuf = Buffer.from(expected, 'utf8');
  if (sigBuf.length !== expectedBuf.length) return false;
  return timingSafeEqual(sigBuf, expectedBuf);
}
