import { NextResponse } from 'next/server';
import { verifyStripeWebhookSignature } from '@/lib/billing/stripe';
import { log } from '@/lib/log';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

interface StripeEvent {
  id?: string;
  type?: string;
  livemode?: boolean;
}

export async function POST(req: Request): Promise<Response> {
  const secret = process.env['STRIPE_WEBHOOK_SECRET']?.trim();
  if (!secret) {
    return NextResponse.json(
      { error: 'billing_not_configured' },
      { status: 503 },
    );
  }

  const payload = await req.text();
  const verified = verifyStripeWebhookSignature(
    payload,
    req.headers.get('stripe-signature'),
    secret,
  );
  if (!verified.ok) {
    return NextResponse.json({ error: verified.error ?? 'invalid_signature' }, { status: 400 });
  }

  let event: StripeEvent;
  try {
    event = JSON.parse(payload) as StripeEvent;
  } catch {
    return NextResponse.json({ error: 'invalid_json' }, { status: 400 });
  }

  if (!event.id || !event.type) {
    return NextResponse.json({ error: 'invalid_event' }, { status: 400 });
  }

  // Contract-only until real Stripe customer/price mappings are configured.
  // Verified events are acknowledged and observable, but never mutate tenant plan by guesswork.
  log('info', 'verified Stripe webhook received', {
    traceId: event.id,
    err: undefined,
  });

  return NextResponse.json({
    received: true,
    eventId: event.id,
    handled: false,
    reason: 'billing_catalog_not_configured',
  });
}
