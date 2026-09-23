# 0019 — Session-authenticated API CSRF boundary

**Status:** APPROVED · **Owner:** CTO / Principal Engineer · **Date:** 2026-09-23

## Goal

Apply the exact same-origin browser mutation boundary to session-authenticated APIs that can mutate
tenant state or incur AI/provider cost.

## Contract

- tRPC `POST /api/trpc/*` requests must pass `isSameOriginMutation()` before router execution.
  GET remains available for read-only query transport.
- `POST /api/copilot/stream` must pass the same guard before parsing input or invoking the AI
  provider.
- Machine-to-machine endpoints keep their own authentication contracts and are not subject to this
  browser CSRF guard.

## Acceptance

- Cross-origin tRPC POST and Copilot POST receive 403 before tenant lookup/provider invocation.
- Same-origin browser requests continue working.
- API v1, cron and Stripe webhook authentication are unchanged.
- `pnpm verify` and the Next.js production build remain green.
