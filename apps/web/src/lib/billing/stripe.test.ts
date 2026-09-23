import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { verifyStripeWebhookSignature } from './stripe';

describe('Stripe webhook signature', () => {
  const secret = 'whsec_test_secret';
  const payload = JSON.stringify({ id: 'evt_test', type: 'customer.subscription.updated' });
  const timestamp = 1_800_000_000;
  const signature = createHmac('sha256', secret).update(`${timestamp}.${payload}`).digest('hex');

  it('accepts a valid v1 signature inside tolerance', () => {
    expect(
      verifyStripeWebhookSignature(payload, `t=${timestamp},v1=${signature}`, secret, timestamp * 1000),
    ).toMatchObject({ ok: true, timestamp });
  });

  it('rejects tampered payloads', () => {
    expect(
      verifyStripeWebhookSignature(payload + 'x', `t=${timestamp},v1=${signature}`, secret, timestamp * 1000),
    ).toMatchObject({ ok: false, error: 'invalid_signature' });
  });

  it('rejects stale signatures', () => {
    expect(
      verifyStripeWebhookSignature(payload, `t=${timestamp},v1=${signature}`, secret, (timestamp + 301) * 1000),
    ).toMatchObject({ ok: false, error: 'expired_signature' });
  });
});
