# ADR-006 — Real authentication: Auth.js v5 + Microsoft Entra ID, on the existing `hub.user`/`membership`/`role` model

**Status:** Accepted (CTO, 2026-07-16); **amended 2026-12-11** with implementation decisions (T-1053, owner-approved) — see "Amendments" · **Supersedes:** Supabase Auth line in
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

## Amendments — implementation of T-1053 (2026-12-11)

Decisions taken while implementing Fase C. They refine the decisions above; none reverses them.
Everything below is **implemented behind `AUTH_MODE`** and **not active in production** (see
"Rollout status"). Approvals are the owner's (2026-12-11); the CTO's security review is still pending.

### A1. `AUTH_MODE=demo|entra`, default `demo` (OQ-019 A)
`getSession()` is asynchronous. `demo` keeps today's behaviour (the demo owner `['*']` behind the
access gate; no database access). `entra` resolves session cookie → `hub.session` (by token hash) →
`hub.membership` of the requested tenant → `hub.role` permissions, deny-by-default. An invalid value
fails loudly. Consequence for §5: this supersedes the spec 0009 sentence "no calling code changes" —
call sites now `await` the seam, but the seam is still the only place that produces permissions.
The session rules live in a pure module (`apps/web/src/lib/auth-session.ts`) behind a `SessionStore`
interface so they are unit-testable without a database.

### A2. Tenant binding for tRPC and the Copilot route (closes the Fase A exposure, in `entra` mode)
In `entra` mode `permissionProcedure` resolves the session for the `tenantSlug` named in the procedure
input (`ctx.sessionFor`) instead of trusting the `x-tenant-slug` header or the input: unauthenticated →
`UNAUTHORIZED`; no membership (including an unknown tenant, indistinguishable from a foreign one, to
avoid tenant enumeration) → `FORBIDDEN` before the handler runs; permissions and `actorId` (the real
`hub.user.id`) come from the membership. `/api/copilot/stream`, which had no authorization of its own,
now requires membership plus `ai.copilot.use`. Acceptance test: `auth-cross-tenant.integration.test.ts`
(real database, real routers, real `createContext`).

### A3. Session tokens are stored hashed (decision of 2026-12-07, risk R7)
`hub.session.session_token` holds the SHA-256 hex digest. A wrapper around the adapter
(`withHashedSessionTokens`) hashes on the way in and hands Auth.js the plaintext on the way out.
Session tokens are 256-bit random values, so an unsalted fast hash is sufficient.

### A4. Own minimal adapter instead of `@auth/drizzle-adapter` (changes plan §2.2; CTO point 2 to confirm)
`hub.user` has no `emailVerified`/`image`, and OQ-018 A forbids the automatic sign-up and automatic
account linking that adapter performs. `createHubAdapter` implements only reads and session persistence;
`createUser`, `updateUser` and `linkAccount` fail closed. Auth.js still performs all OIDC work. The
dependency was removed. `emailVerified` is always `null`: the IdP email is not trusted as verified.

### A5. Sign-in policy (OQ-018 A + OQ-020 A)
Only **pre-existing** users may sign in; there is no automatic sign-up. `decideSignIn` applies, in order:
1. `iss` must equal `https://login.microsoftonline.com/{tid}/v2.0` for the token's own `tid` (Auth.js already
   re-validates the issuer per `tid`; this is a second barrier).
2. `tid` must be in `AUTH_ALLOWED_ENTRA_TENANTS` — required, fail-closed (empty = nobody), checked on **every**
   sign-in, so removing a tenant also cuts off identities already linked from it.
3. An already-linked identity signs in.
4. Otherwise first login: link only if the `email` claim matches an existing `hub.user` (case-insensitive),
   that user has an active membership in some tenant and no other identity is linked. Linking writes `account`
   and `user.provider`/`provider_account_id` in one transaction and stores no provider tokens.
Rejections are logged with a reason code only (no email, no claims).

### A6. Sessions
`database` strategy (as in §2), **8 h** lifetime refreshed hourly. The spec did not fix a lifetime; this is an
implementation default to revisit.

### Rollout status and residual risks
- **Production runs `AUTH_MODE=demo`.** The exposure of the Fase A probe is therefore still open there until the
  cutover (Fase D, T-1054), which needs explicit CTO confirmation, a cutover plan and a rollback plan.
- **Not verified against a real Entra application.** Verified: unit and real-database tests, plus HTTP smoke tests
  of the production build in `entra` mode with placeholder credentials (login page, provider list, session read
  through the adapter, redirects, 403/404 on other tenants). The full OIDC round trip needs the owner's Entra
  app registration.
- **First-link-by-email is trust-on-first-use** within an allowed Entra tenant: the `email` claim is controlled by that
  directory's administrators. The allowlist narrows who can claim it; pre-binding `tid` + `oid` through an
  administrator invitation (OQ-020 option B, with M7/T-0701) would remove it.
- The identity key is Auth.js' `sub` (per application); the `tid` is validated but not persisted.
- `hub.user.auth_user_id` (Supabase Auth link from `hub_013`) is unused; keep-or-drop remains a CTO decision (R3).
- Not built yet: sign-out, a way to switch tenant from inside the app (today: open `/`), administrator invitations (T-0701).

### A7. Tenant picker (2026-12-11)
The sign-in redirect lands on `/`. In `entra` mode that page lists the user's own tenants (`listUserTenants`: ACTIVE
memberships only, name/slug/industry): none → notice, one → redirect to its dashboard, several → picker (ES/EN). The list is
a convenience, not an authorization: every tenant page and procedure re-checks the membership. Without a session `/` redirects
to `/login`. In `demo` mode `/` is unchanged (fixed demo tenants).

### A8. Sign-out and tenant switch (2026-12-11)
In `entra` mode the sidebar (desktop: bottom; mobile panel: top, so it needs no scrolling) shows an account menu. "Sign out"
is a server action that calls Auth.js `signOut`, which deletes the `hub.session` row (hashed token) and clears the cookie;
the old cookie no longer opens any page. "Switch organisation" links to `/` (A7 picker) and appears only when the user has
more than one ACTIVE membership. In `demo` mode there is no menu content change: sign-out just returns to `/`.
