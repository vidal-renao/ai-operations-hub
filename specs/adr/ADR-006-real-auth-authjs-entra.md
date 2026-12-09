# ADR-006 — Real authentication: Auth.js v5 + Microsoft Entra ID, on the existing `hub.user`/`membership`/`role` model

> Actualización del propietario del 2026-11-29. El proveedor Entra ha sido sustituido por Supabase Auth y el usuario queda limitado a una empresa en esta fase. Consultar `0010-sector-crm.md` y ADR-007. Este documento conserva el contexto histórico de la decisión anterior.

**Status:** Accepted (CTO, 2026-07-16) · **Supersedes:** Supabase Auth line in
`0002-architecture.md` §stack/§72; WorkOS line in `0004-plan.md` M1 and `0005-tasks.md` T-0105.

## Context

T-0105 was speculatively described in three places, inconsistently: `0002-architecture.md` said
Supabase Auth, `0004-plan.md`/`0005-tasks.md` said Auth.js + WorkOS. None of it was built — a
Fase A repo audit (this session, see `0009-real-auth.md` "Current Truth") found **zero** auth
code, but found that the M1 identity model (`hub.user`, `hub.membership`, `hub.role`) already
exists, is RLS-protected where tenant-scoped, and is seeded with 3 demo users. A live production
probe additionally confirmed the app's tenant isolation has a real, exploitable gap today: the
`tenantSlug` a tRPC call operates on is client-supplied and untrusted (see 0009 "Confirmed
exposure") — this ADR's decision closes that gap as a side effect of shipping real auth.

## Decisions

### 1. Reuse `hub.user` / `hub.membership` / `hub.role` — do not build `hub.app_user`

The mission's default design assumed nothing existed and proposed a new `hub.app_user` table.
The audit found something better already in place: `hub.user` (global identity, `sso_subject`
column already anticipating SSO), `hub.membership` (`@tenant`, links user↔tenant↔role, RLS
forced), `hub.role` (`@tenant`, `permissions text[]`, RLS forced), all seeded and already wired
into the M1 data model documented in `0003-data-model.md`. Building a parallel `app_user` table
would fork identity into two unreconciled models for no benefit. Extension only:
`hub.user` gains `provider` + `provider_account_id` (a compound-unique pair) so a second IdP is a
data addition later, not a schema rewrite — the multi-provider design the mission asked for,
without implementing a second provider now.

### 2. Auth.js v5 (next-auth), not Supabase Auth, not WorkOS

- **Not Supabase Auth** (0002's line): Supabase Auth's `auth.users` lives at the **project**
  level of the shared Supabase project (`focgfmhgfmhmcbywwsej`) — the same Hobby-plan project
  hosting unrelated apps (Ticket System, others). Adopting it would put this app's user identity
  in a global table those other apps also touch, the exact collision class CLAUDE.md's "shared
  Supabase project" rule warns against for `hub.*` tables. Auth.js's adapter tables live in our
  own `hub` schema instead — no collision risk.
- **Not WorkOS** (0004/0005's line): WorkOS is a paid third-party identity vendor whose main value
  is aggregating many enterprise IdPs behind one API. This mission needs exactly one IdP (Entra
  ID) for v1; paying for and depending on an aggregation vendor to reach a single provider is
  unjustified complexity and cost for the current scope. Revisit if/when a second IdP customer
  materializes and the aggregation actually earns its cost.
- **Auth.js v5**: first-class App Router route handlers, database-session adapter support (so
  sessions live in `hub.session`, centrally revocable and auditable — not stateless-JWT-only,
  matching the project's "everything is audited, everything revocable centrally" posture), and an
  official Microsoft Entra ID OIDC provider maintained upstream.

### 3. First IdP: Microsoft Entra ID (OIDC), multi-tenant app registration

Per the mission's own rationale: the target customer profile (Swiss/DACH IT departments) already
operates Microsoft 365/Entra ID — this is the lowest-friction adoption path, not an arbitrary
technical preference. The Entra app registration uses the **multi-tenant** (`common`) endpoint so
any customer's own Entra directory can sign in without Vidal provisioning per-customer app
registrations — see Fase B.5 for the exact Azure Portal steps and resulting env vars.

### 4. Sessions are persisted, NOT tenant-scoped

`hub.session` and `hub.account` (Auth.js adapter tables) are **not** `@tenant` tables — a session
belongs to a user, and a user may hold memberships in multiple tenants (the model already supports
this). RLS is enabled on both for defense in depth, but the applicable policy is "service-role
only" (no `tenant_isolation` policy, since there is no single tenant to isolate by) — documented
explicitly in `0009-real-auth.md` and in `rls/apply.ts` so `rls-check`'s red-team never
misclassifies these as tables missing tenant isolation.

### 5. Tenant resolution moves server-side, sourced from `hub.membership`

The Fase A probe proved the current `tenantSlug` (tRPC input, occasionally mirrored in an
`x-tenant-slug` header that turned out to carry no authority at all) is trusted with zero
verification. Post-T-0105, `getSession()` requires a `tenantSlug`, resolves the authenticated
user's `hub.membership` row for THAT tenant, and returns permissions only if a membership exists
— otherwise the request is rejected before any tenant data is queried. This is RLS's second line
of defense (the `SET LOCAL app.tenant_id` value itself already only ever came from server code —
this ADR fixes what value is allowed to reach that call, not the RLS mechanism itself).

## Consequences

- One more OAuth/session vendor surface (Entra ID) to operate, but it replaces a shared secret
  (`ACCESS_KEY`) that was never real authentication — a strict security improvement.
- `hub.user.sso_subject` becomes a deprecated column (superseded by `provider_account_id`); kept
  one release for safety, dropped later once confirmed unused.
- M7's user-management UI (inviting users, assigning roles from the UI) still needs building —
  this ADR ships the minimum to log in and resolve real permissions, not full self-service admin.
- `ACCESS_KEY`'s fate (kept as emergency fallback vs. removed) is Fase D's decision, gated on CTO
  sign-off — not implied by this ADR.
