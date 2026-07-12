# 0007 — Enterprise hardening wave

**Status:** APPROVED · **Owner:** CTO / Principal engineer · **Last updated:** 2026-07-12

> Source: post-0006 architecture review (HEAD `9b89aa1`). The platform is production-grade on
> multi-tenancy, RLS, the async runner (ADR-001), and the demo access gate. What separates it from
> a **premium enterprise** posture is not features — it is the *reliability and security envelope*
> around the app it already has. This wave closes four gaps that are pure quality uplift and depend
> on **no product decision** (unlike SSO/T-0105 or M6, which are gated on the human CTO).
>
> Ordered most-critical-first.

## Principles for this wave

1. **Fail safe, fail visible.** A server error must never leak a stack trace to a tenant, and must
   never take down more of the app than the failing subtree. Every failure is logged with
   correlation, shown as a calm recoverable surface, and (for RLS/tenant errors) never silently
   degraded.
2. **Security by default at the edge.** Baseline browser protections (CSP, HSTS, framing, sniffing)
   are headers, not code paths — they apply to every response including error pages, with no way to
   forget them per-route.
3. **One auth seam.** Demo-mode authorization (`['*']`) is a *deliberate stopgap*, but it must live
   in exactly one auditable function so that landing SSO (T-0105) is a single-file change, not a
   grep-and-pray across the app.
4. **Observability is not optional at enterprise scale.** Every server error carries a trace id that
   also reaches the user, so a support ticket maps to a log line.
5. **SDD throughout.** Each item is a task in `0005-tasks.md` with a requirement ID here and a commit
   SHA. It ships behind `pnpm verify` (typecheck + lint + test + rls-check), which must stay green.

## Requirements

### Security envelope (P0 — most critical)
- **FR-HARD-01** Every response carries a baseline security header set, applied globally (Next.js
  `headers()` so it also covers error/not-found responses):
  `Strict-Transport-Security` (2y, includeSubDomains, preload), `X-Content-Type-Options: nosniff`,
  `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`,
  `Permissions-Policy` (deny camera/microphone/geolocation/payment), and a
  `Content-Security-Policy` that permits exactly what the app uses (self; inline styles for
  next/font + React; connect to Supabase; images data/blob; `frame-ancestors 'none'`;
  `object-src 'none'`; `base-uri 'self'`; `form-action 'self'`) and nothing else.
- **NFR-HARD-01** A test pins the header contract (the CSP directives and the static headers) so a
  future edit can't silently drop a protection. Runs in `pnpm verify`.

### Resilience surfaces (P0)
- **FR-HARD-02** The App Router has real error/loading/empty surfaces, styled in the ADR-003 cockpit
  language (no default Next.js error screen ever reaches a tenant):
  - `global-error.tsx` — last-resort boundary for the root layout.
  - a route-group `error.tsx` for the authenticated app (`/app/[tenantSlug]`), recoverable via a
    reset action, showing a trace id, never a stack trace.
  - `loading.tsx` for the dashboard and ITSM list (skeleton, not a spinner) so RSC data fetches
    have an instant, on-brand pending state.
  - a top-level `not-found.tsx`.
- **NFR-HARD-02** The app `error.tsx` logs the error server-side (see FR-HARD-04) via the digest and
  surfaces the same id to the user for support correlation.

### Auth seam (P1)
- **FR-HARD-03** Demo authorization lives in one function, `getSession()` in
  `apps/web/src/lib/auth.ts`, returning `{ actorId, permissions, tenantSlug? }`. Both the tRPC
  context and the tenant layout consume it — no route reconstructs `['*']` inline. The function is
  documented as the T-0105 (SSO) drop-in point, and behaviour is byte-for-byte unchanged today
  (still demo owner) so this is a pure refactor with no runtime change.

### Observability (P1)
- **FR-HARD-04** A single structured logger (`apps/web/src/lib/log.ts`) emits one-line JSON with a
  stable shape (`level`, `msg`, `traceId`, optional `tenantId`, `err`), matching the existing cron
  logging style (`src:"..."`). Server error boundaries and the tRPC/API error paths log through it.
  A trace id is generated per server error and returned to the client boundary so the id a user sees
  equals the id in the logs.

## Acceptance

1. `curl -sI` on a production page shows all six header families; the CSP contains
   `frame-ancestors 'none'` and `object-src 'none'`; the header-contract test is green in
   `pnpm verify`.
2. Forcing a throw in an app route renders the cockpit-styled `error.tsx` with a visible trace id and
   a working "try again", not a Next.js stack screen; the same trace id appears in the server logs.
3. A bad URL under `/app/...` renders the branded `not-found.tsx`; the dashboard shows a skeleton
   while its data loads.
4. `getSession()` is the only place `['*']` is produced; `context.ts` and `layout.tsx` both call it;
   `pnpm verify` stays green and the app behaves identically (still demo owner).
5. `pnpm verify` (typecheck + lint + test + rls-check) is green; no new tables → rls-check unchanged.

## Out of scope (tracked elsewhere)

- Real SSO / per-user RBAC (T-0105) — this wave only *centralizes* the demo seam so SSO is a drop-in.
- Rate-limiting the access gate and a CSP report endpoint — worth doing, but need shared state
  (Postgres) / a decision; deferred to a later ops task, noted in the RUNBOOK.
- M6 Agent Builder — still gated on explicit CTO confirmation.
