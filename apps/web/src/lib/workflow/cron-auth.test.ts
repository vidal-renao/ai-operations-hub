import { describe, it, expect } from 'vitest';
import { createHmac } from 'node:crypto';
import { verifyCronRequest, CRON_MAX_SKEW_SECONDS } from './cron-auth';

const SECRET = 'test-secret-0123456789abcdef';

function headersOf(entries: Record<string, string>): { get(name: string): string | null } {
  const map = new Map(Object.entries(entries).map(([k, v]) => [k.toLowerCase(), v]));
  return { get: (name) => map.get(name.toLowerCase()) ?? null };
}

function sign(ts: string, secret = SECRET): string {
  return createHmac('sha256', secret).update(ts).digest('hex');
}

describe('verifyCronRequest', () => {
  const now = 1_800_000_000;

  it('accepts a fresh, correctly signed request', () => {
    const ts = String(now);
    const h = headersOf({ 'x-cron-timestamp': ts, 'x-cron-signature': sign(ts) });
    expect(verifyCronRequest(h, SECRET, now)).toBe(true);
  });

  it('accepts skew inside the ±30s window', () => {
    const ts = String(now - CRON_MAX_SKEW_SECONDS);
    const h = headersOf({ 'x-cron-timestamp': ts, 'x-cron-signature': sign(ts) });
    expect(verifyCronRequest(h, SECRET, now)).toBe(true);
  });

  it('rejects a replayed (stale) timestamp', () => {
    const ts = String(now - CRON_MAX_SKEW_SECONDS - 1);
    const h = headersOf({ 'x-cron-timestamp': ts, 'x-cron-signature': sign(ts) });
    expect(verifyCronRequest(h, SECRET, now)).toBe(false);
  });

  it('rejects a timestamp from the future beyond the window', () => {
    const ts = String(now + CRON_MAX_SKEW_SECONDS + 1);
    const h = headersOf({ 'x-cron-timestamp': ts, 'x-cron-signature': sign(ts) });
    expect(verifyCronRequest(h, SECRET, now)).toBe(false);
  });

  it('rejects a signature computed with the wrong secret', () => {
    const ts = String(now);
    const h = headersOf({ 'x-cron-timestamp': ts, 'x-cron-signature': sign(ts, 'wrong-secret') });
    expect(verifyCronRequest(h, SECRET, now)).toBe(false);
  });

  it('rejects a tampered timestamp (signature no longer matches)', () => {
    const ts = String(now);
    const h = headersOf({ 'x-cron-timestamp': String(now + 5), 'x-cron-signature': sign(ts) });
    expect(verifyCronRequest(h, SECRET, now)).toBe(false);
  });

  it('rejects missing headers', () => {
    expect(verifyCronRequest(headersOf({}), SECRET, now)).toBe(false);
    expect(verifyCronRequest(headersOf({ 'x-cron-timestamp': String(now) }), SECRET, now)).toBe(false);
    expect(verifyCronRequest(headersOf({ 'x-cron-signature': sign(String(now)) }), SECRET, now)).toBe(false);
  });

  it('rejects a non-numeric timestamp', () => {
    const h = headersOf({ 'x-cron-timestamp': 'now', 'x-cron-signature': sign('now') });
    expect(verifyCronRequest(h, SECRET, now)).toBe(false);
  });

  it('rejects when CRON_SECRET is not configured', () => {
    const ts = String(now);
    const h = headersOf({ 'x-cron-timestamp': ts, 'x-cron-signature': sign(ts) });
    expect(verifyCronRequest(h, undefined, now)).toBe(false);
    expect(verifyCronRequest(h, '', now)).toBe(false);
  });

  it('rejects a malformed signature without throwing', () => {
    const ts = String(now);
    const h = headersOf({ 'x-cron-timestamp': ts, 'x-cron-signature': 'zz-not-hex' });
    expect(verifyCronRequest(h, SECRET, now)).toBe(false);
  });
});
