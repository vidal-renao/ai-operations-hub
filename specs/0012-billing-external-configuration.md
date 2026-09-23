# 0012 — Billing external-configuration boundary

**Status:** APPROVED · **Date:** 2026-09-23

Stripe remains the billing provider selected by spec 0011. Repository code may implement the
server-only signature boundary and a truthful billing status surface without inventing Stripe
resources.

## Shipped boundary

- `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET` remain server-only environment values.
- `/api/billing/stripe/webhook` fails closed with 503 when the webhook secret is absent.
- When configured, the endpoint verifies Stripe's timestamped `v1` HMAC-SHA256 signature with a
  five-minute replay tolerance before parsing or acknowledging the event.
- A verified event is observable but does **not** mutate `organization.plan` until a real
  customer/price catalog mapping exists.

## BLOCKED_EXTERNAL

Live checkout, subscription creation/cancellation and automatic plan mutation remain blocked until
the operator supplies actual Stripe account credentials and approved price IDs. No placeholder
customer, subscription or price identifiers may be persisted.
