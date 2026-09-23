import { createHmac, timingSafeEqual } from 'node:crypto';

const DEFAULT_TOLERANCE_SECONDS = 300;

export interface StripeSignatureResult {
  ok: boolean;
  timestamp?: number;
  error?: 'missing_signature' | 'invalid_signature' | 'expired_signature';
}

function parseStripeSignature(header: string): { timestamp: number | null; signatures: string[] } {
  let timestamp: number | null = null;
  const signatures: string[] = [];
  for (const part of header.split(',')) {
    const [key, value] = part.trim().split('=', 2);
    if (key === 't' && value) {
      const parsed = Number.parseInt(value, 10);
      if (Number.isFinite(parsed)) timestamp = parsed;
    } else if (key === 'v1' && value) {
      signatures.push(value);
    }
  }
  return { timestamp, signatures };
}

export function verifyStripeWebhookSignature(
  payload: string,
  signatureHeader: string | null,
  secret: string,
  nowMs = Date.now(),
  toleranceSeconds = DEFAULT_TOLERANCE_SECONDS,
): StripeSignatureResult {
  if (!signatureHeader) return { ok: false, error: 'missing_signature' };

  const { timestamp, signatures } = parseStripeSignature(signatureHeader);
  if (!timestamp || signatures.length === 0) return { ok: false, error: 'invalid_signature' };

  const ageSeconds = Math.abs(Math.floor(nowMs / 1000) - timestamp);
  if (ageSeconds > toleranceSeconds) {
    return { ok: false, timestamp, error: 'expired_signature' };
  }

  const expected = createHmac('sha256', secret).update(`${timestamp}.${payload}`, 'utf8').digest('hex');
  const expectedBuffer = Buffer.from(expected, 'hex');

  for (const candidate of signatures) {
    if (!/^[a-f0-9]{64}$/i.test(candidate)) continue;
    const candidateBuffer = Buffer.from(candidate, 'hex');
    if (candidateBuffer.length === expectedBuffer.length && timingSafeEqual(candidateBuffer, expectedBuffer)) {
      return { ok: true, timestamp };
    }
  }

  return { ok: false, timestamp, error: 'invalid_signature' };
}

export function stripeBillingConfigured(): boolean {
  return Boolean(
    process.env['STRIPE_SECRET_KEY']?.trim() &&
    process.env['STRIPE_WEBHOOK_SECRET']?.trim(),
  );
}
