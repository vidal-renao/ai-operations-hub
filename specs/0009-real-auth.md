# 0009 — T-0105: Real Authentication (Auth.js + Microsoft Entra ID)

> Actualización del propietario del 2026-11-29. El proveedor Entra ha sido sustituido por Supabase Auth y el usuario queda limitado a una empresa en esta fase. Consultar `0010-sector-crm.md` y ADR-007. Este documento conserva el contexto histórico de la decisión anterior.

**Status:** APPROVED (CTO 2026-07-16, this session) · **Owner:** CTO / Principal engineer
**Requirements:** NFR-SEC-02 (SSO + RBAC), FR-HARD-03 (single auth seam — already shipped, T-1003)
**Supersedes:** the Supabase Auth line in `0002-architecture.md` §stack/§72, the WorkOS line in
`0004-plan.md` M1 and `0005-tasks.md` T-0105. See ADR-006 for the decision record.

> Repo-grounded, written after Fase A audit (this session). Current Truth below is verified,
> not assumed.

---

## Current Truth (verified 2026-07-16)

**Already in place (reused, not rebuilt):**
- **Data model already exists and is seeded**: `hub.user` (global identity, RLS **not** applicable —
  not `@tenant`; `email`, `sso_subject` column already present but unused), `hub.membership`
  (`@tenant`, RLS forced — links `user_id` × `tenant_id` × `role_id`), `hub.role` (`@tenant`, RLS
  forced — `permissions text[]`). 3 users / 3 memberships / 6 roles seeded across the 3 demo tenants.
- **The auth seam**: `getSession()` in `apps/web/src/lib/auth.ts` (T-1003, FR-HARD-03) — the
  **only** place demo permissions (`actorId: 'demo-user'`, `permissions: ['*']`) are produced.
  Two consumers: `server/context.ts` (tRPC context → every `audit()`/`created_by` write) and
  `app/[tenantSlug]/layout.tsx` (sidebar permission filtering). T-0105 is a change to this seam
  and its two call sites — no other file constructs `['*']`.
- **RBAC catalog**: `config/rbac.json` — the permission keys a `hub.role.permissions` row draws from.

**Missing (this spec's build):**
- Auth.js v5 login flow against Microsoft Entra ID (OIDC).
- `hub.session` table (persisted server-side sessions — auditable, centrally revocable; NOT
  stateless-JWT-only, consistent with "everything is audited").
- `hub.user` gains `provider` + `provider_account_id` (unique compound) so a future second IdP
  does not require a schema rewrite — designed for multi-provider, only Entra ID wired now.
- Server-side tenant resolution from the authenticated session's memberships — replacing the
  client-supplied `tenantSlug` trust that Fase A's probe proved has **zero enforcement today**
  (see "Confirmed exposure" below).

## Confirmed exposure (Fase A probe, not just reasoning)

A live production probe (`itsm.listTickets`) showed: (a) changing the `x-tenant-slug` HEADER to a
mismatched tenant made no difference — the header carries no authority; (b) the `tenantSlug` field
inside the tRPC **input**, entirely client-chosen, is what every procedure's `resolveTenantId()`
trusts. Combined with `getSession()` returning `['*']` for anyone holding the shared `ACCESS_KEY`,
**any caller with that one shared secret can read/write any tenant by typing its slug** — no header
manipulation needed. This is not a "theoretical" gap; it is the exact reason T-0105 is scoped as a
security migration, not a feature. Fixed by this spec: the tenant a request may act as must come
from the authenticated session's `hub.membership` rows, resolved server-side; a `tenantSlug` the
caller has no membership for must be rejected before any query runs.

---

## Scope

### In scope
- Auth.js v5 (`next-auth@5`, App Router route handlers) with **one** OIDC provider: Microsoft
  Entra ID. Multi-tenant Entra app registration (`common` endpoint) so any customer's Entra
  tenant can sign in — not restricted to Vidal's own directory.
- `hub.session` (`@tenant`? — **no**, sessions are per-user, not per-tenant; see ADR-006 §RLS) +
  `hub.user` extension (`provider`, `provider_account_id`).
- `getSession()` rewritten to resolve: session cookie → `hub.session` → `hub.user` →
  `hub.membership` (filtered to the tenant the request is FOR, validated, not assumed) → `hub.role`
  → permissions. Falls back to `[]` (deny-all) for any user without a membership in the requested
  tenant — never `['*']`.
- Every `actorId`/`created_by` write path repointed to the real `user.id`.
- Minimal login UI: sign-in button → Entra redirect → callback → tenant picker if the user has
  >1 membership → app.

### Out of scope (explicitly, per mission)
- Multiple simultaneous IdPs per tenant (Google Workspace, generic SAML) — schema allows it later
  (`provider` column), not implemented now.
- M7 user/role management UI beyond the minimum to test login (inviting users, editing roles from
  the UI) — that is M7 T-0701.
- Removing `ACCESS_KEY` — Fase D of the mission governs its fate, gated on CTO confirmation.

---

## Data model (new/changed — authoritative here, mirror into `0003-data-model.md` after Fase C)

- **`hub.user`** (existing, altered): + `provider text` (e.g. `'entra-id'`), + `provider_account_id text`
  (the IdP's stable subject/oid), unique constraint `(provider, provider_account_id)`. `sso_subject`
  (existing, currently unused) is superseded by `provider_account_id` — kept for one release as a
  deprecated alias, dropped in a later migration once confirmed unused.
- **`hub.session`** (new, global — not `@tenant`, see ADR-006): `id, user_id → hub.user, session_token
  (unique, hashed), expires_at, created_at`. Auth.js' `SessionToken` adapter shape.
  RLS: **enabled, but the policy is "service-role only"** — no `tenant_isolation` policy applies
  (sessions aren't tenant data); only the server (via `DATABASE_URL`, never the browser) touches
  this table. Documented explicitly so `rls-check`'s red-team doesn't misclassify it as a gap.
- **`hub.account`** (new, global, Auth.js adapter requirement): the OAuth account link table
  (`user_id`, `provider`, `provider_account_id`, tokens) — standard Auth.js schema, superset of
  what we'd hand-roll; using it avoids reinventing OIDC token handling.
- **`hub.membership`** (unchanged) is now the SOURCE OF TRUTH for which tenants a session may act as.

## APIs & contracts

- `POST/GET /api/auth/[...nextauth]` — Auth.js route handler (sign-in, callback, sign-out, session).
- `getSession(req)` (rewritten): reads the Auth.js session (cookie), resolves `hub.user`, then
  requires an explicit `tenantSlug` to resolve `hub.membership` for THAT tenant — returns
  `{ actorId: user.id, permissions: role.permissions, tenantSlug }` or throws/`permissions: []`
  if no membership exists for the requested tenant. **No calling code changes** (same contract
  shape as today) — only the seam's internals change, per T-1003's design intent.
- tRPC context (`server/context.ts`): stops trusting a bare header; it now calls the rewritten
  `getSession()` which validates membership before returning any non-empty permission set.

## Security & permissions

- Tenant resolution: authenticated session → `hub.membership` (server-side query) — **never** a
  client-supplied header or input field taken at face value. A `tenantSlug` with no matching
  membership row is rejected (`FORBIDDEN`/`NOT_FOUND`), not silently ignored or defaulted.
- A user without ANY role assigned (`membership.role_id IS NULL`) gets `permissions: []` — deny by
  default, same principle as M6a's agent permission ceiling.
- `hub.session`/`hub.account` hold provider tokens — never logged; audit entries carry `actorId`
  (the `user.id`) only.
- `ACCESS_KEY` gate remains active through Fase C (defense in depth even after login works) —
  its removal/retention is Fase D's explicit decision, not assumed here.

## Migrations
- **012_real_auth**: `hub.session`, `hub.account`, `hub.user` + provider/provider_account_id columns
  + unique constraint. Applied via Supabase MCP `apply_migration`, mirrored in Drizzle schema +
  `rls/apply.ts` (documents the "service-role only" RLS stance for session/account explicitly).

## Tests (Fase C, per CLAUDE.md DoD)
- Successful login → session created → `getSession()` resolves real permissions for a membership.
- Invalid/expired session → treated as unauthenticated (no fallback to `['*']`).
- User authenticated but with zero memberships anywhere → `permissions: []`, no tenant resolvable.
- **Cross-tenant rejection (closes the Fase A finding for real):** a user with a membership ONLY in
  tenant A, calling any procedure with `tenantSlug: B` (their real membership tenant vs. an
  arbitrary other one) — regardless of any header — must receive `FORBIDDEN`/`NOT_FOUND`, never
  tenant B's data. This is the acceptance test for the exposure found in Fase A.
- `rls-check`: `hub.session`/`hub.account` documented as non-`@tenant` (no red-team assertion
  expected there); `hub.membership`/`hub.role` red-team continues to pass.

## Risks
1. **Cutover breaking everyone's access** (High) — mitigated by Fase D's explicit gate + rollback
   plan (not executed without CTO sign-off).
2. **Entra multi-tenant consent friction** for a customer's own Entra admin — documented in
   RUNBOOK as a Fase B.5 dashboard step, not automatable.
3. **Session table becomes a new tenant-data blind spot** — mitigated by explicitly documenting
   its non-`@tenant` RLS stance (so it's never miscounted as "missing tenant_isolation").
