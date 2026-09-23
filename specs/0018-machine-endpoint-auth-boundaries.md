# 0018 — Machine endpoint authentication boundaries

**Status:** APPROVED · **Owner:** CTO / Principal Engineer · **Date:** 2026-09-23

## Goal

Ensure the web-session middleware does not accidentally block machine-to-machine endpoints that
already have stronger route-specific authentication.

## Boundary

The middleware's Supabase session-cookie gate applies to browser application routes and internal
session-authenticated APIs. It must **bypass only** these route-authenticated/public endpoint groups:

- `/api/auth/*` — public browser auth endpoints; mutation routes enforce same-origin where applicable.
- `/api/cron/*` — workflow runner performs HMAC + timestamp authentication.
- `/api/health/*` — intentionally non-tenant operational health surfaces.
- `/api/v1/*` — external API; each protected resource authenticates its scoped hashed API key.
  `/api/v1/openapi` remains public documentation.
- `/api/billing/stripe/webhook` — Stripe signature verification is the authentication boundary.

No other `/api/*` route bypasses the Supabase session gate by default.

## Acceptance

- An external API-key request can reach `/api/v1/*` without a browser session cookie.
- A Stripe webhook can reach its handler without a browser session cookie and is still rejected
  unless its Stripe signature validates.
- tRPC, admin APIs, onboarding/preferences and tenant pages remain session-gated.
- Route classification is pure and unit-tested.
