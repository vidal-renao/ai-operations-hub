# 0014 — Auth mutation origin hardening

**Status:** APPROVED · **Owner:** CTO / Principal Engineer · **Date:** 2026-09-23

## Goal

Harden every browser-facing authentication mutation against cross-site form/fetch submission without
changing the Supabase Auth identity model from ADR-007.

## Contract

All POST endpoints that create, rotate, update, or destroy an application authentication session
must reject requests whose browser origin cannot be tied to the request origin:

- login;
- registration;
- forgot-password request;
- reset-password update;
- confirmation/recovery session exchange;
- logout.

Validation order:

1. if an `Origin` header exists, its normalized origin must equal `new URL(req.url).origin`;
2. otherwise a `Referer` header may establish the same-origin relationship;
3. missing, malformed, cross-origin or merely same-site evidence fails closed.

The check must be centralized, unit-tested, and must never trust a client-supplied tenant id or
redirect host.

## Acceptance

- Cross-origin auth mutations return HTTP 403 and perform no provider call/state mutation.
- Same-origin requests remain functional.
- The existing safe relative redirect rule remains in place for login.
- `pnpm verify` and the production Next.js build stay green.
