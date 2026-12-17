# AGENTS.md — Operating manual for autonomous coding agents

> For Codex, GitHub Copilot Workspace, Cursor, or any autonomous agent working in this repo.
> The **rule sections** (Hard constraints, SDD workflow, Database layout, Stop conditions) mirror
> `CLAUDE.md` and must stay in sync with it — change one, change both. The **orientation sections**
> (What this is, Section map, Shipped architecture, Repo map) are additive project context.
> `CLAUDE.md` "Code conventions" remains authoritative for style.

## What this is

**AI Operations Hub** — one multi-tenant, AI-native operations platform that reshapes itself per
company through **configuration, not code forks**. A hotel, an IT/MSP and a law firm run the *same
build* with different modules, menus, permissions, and AI agents, all derived at runtime from a
tenant row (`activeModules`) + `config/*.json`. Vision: *"One platform. Every industry. Configured,
not customized."* Full product intent in `specs/0001-spec.md`.

You are a senior engineer, not a code generator: prefer fewer, correct, tested changes over volume.

## SDD workflow (Spec-Driven Development)

```
SPEC  →  PLAN  →  TASKS  →  IMPLEMENT  →  VERIFY  →  CHECK OFF
```

1. **SPEC** — `specs/0001-spec.md` (product) is *what/why*; `0002-architecture.md` is *how*. Never contradict them; if code and spec disagree, the spec wins and the code is a bug.
2. **PLAN** — `specs/0004-plan.md` is milestone order. `specs/0006-improvements.md` is the current audit-driven wave.
3. **TASKS** — `specs/0005-tasks.md` is the atomic unit. Take the top unchecked task in the active milestone.
4. **IMPLEMENT** — smallest change that satisfies the task.
5. **VERIFY** — `pnpm verify` (typecheck + eslint + vitest + `rls-check`) MUST pass.
6. **CHECK OFF** — mark the task done in `0005-tasks.md` with the commit SHA. One task per commit; don't batch silently.

Architecture-level decisions are recorded as ADRs in `specs/adr/` (e.g. ADR-001 = the queue pivot).

## Section map — what is real vs scaffolding (as of 2026-12-17, HEAD d55fa6b)

The dynamic menu (`resolveNavigation`) is complete and the sector CRMs (hotel, IT/MSP, real estate) are
real; several horizontal modules are still scaffolding. Know what exists before you touch it:

| Area | Route | State |
|---|---|---|
| Access gate | `/gate` | ✅ real — still active in production **on top of** the Microsoft login (independent of `AUTH_MODE`); retiring it is T-1056 (no spec yet) |
| Dashboard | `/app/[tenant]/dashboard` | ✅ real — live metrics (T-0906 [1c92964]) |
| ITSM Tickets | `/app/[tenant]/itsm/tickets` (+`/new`, `/[id]`) | ✅ real — the reference module |
| ITSM Assets | `/app/[tenant]/itsm/assets` | 🟡 read-only list (no create/edit yet; MSP customer assets below are editable) |
| Copilot | `/app/[tenant]/ai/copilot` | ✅ real — streaming, grounded |
| Workflows | `/app/[tenant]/ai/workflows` (+`/[id]`) | ✅ real — builder + runs (Postgres queue) |
| AI Agents | `/app/[tenant]/ai/agents` (+`/new`, `/[agentId]`) | ✅ real — M6a |
| Marketplace | `/app/[tenant]/marketplace` | ✅ real — activate/deactivate modules. Since PR #15 (2026-12-17): needs session + membership + `platform.marketplace.manage`, dependencies are validated (`planModuleToggle`), and each change is audited as `iam.org.modules` in one transaction (`setOrganizationModules`). Error texts on this page are still hard-coded English |
| Admin: Audit | `/app/[tenant]/admin/audit` | ✅ real — read-only, tenant-scoped |
| Admin: Users & Roles | `/app/[tenant]/admin/users` | ✅ real — invite/revoke (no email: shows the `/login` link), change role, suspend/reactivate; role editor: create/edit/delete roles (no escalation, Owner protected, `stale_role`, `role_in_use`; ADR-008, spec 0012). `hub_023` applied to the shared Supabase 2026-12-12; ADR-007 |
| Admin: Settings | `/app/[tenant]/admin/settings` | ✅ real — rename the company and set the invitation policy (validity, max pending; needs `platform.admin` + `platform.users.manage`; `stale_settings`; ADR-009, spec 0015). Identifier/industry/plan/status/region/modules stay read-only. `hub_024` applied to the shared Supabase 2026-12-12. Branding/security = future specs |
| Documents | `/app/[tenant]/documents` | ✅ real — M6b |
| CRM | `/app/[tenant]/crm/{accounts,contacts,deals}` (+`/new`, `/[id]`) | ✅ real — spec 0010; stage change on deal detail; demo seed + E2E (`apps/web/e2e/crm.spec.ts`) |
| CRM tasks + documents | `/app/[tenant]/crm/tasks` (+`/new`, `/[id]`); document links on CRM records | ✅ real — `hub_025`, `hub_026`, `hub_031` |
| Hotel | `/app/[tenant]/hotel/{reservations,rooms,guests}` (+`/new`, `/[id]`), `/hotel/settings` | ✅ real — reservations with overlap guard (DB triggers `hotel_guard_*`), pending-blocks setting; public booking `hub_032` (`/book/[hotelSlug]`, behind the gate, **not tested end to end**). Depends on `crm` |
| IT / MSP CRM | `/app/[tenant]/crm/msp/{contracts,quotes,assets,maintenance}` (+`/new`, `/[id]`), `/crm/msp/settings` | ✅ real — `hub_027`, `hub_030`; customer-consistency triggers on `itsm_ticket/itsm_asset/msp_contract`. Depends on `itsm` + `crm` |
| Real estate | `/app/[tenant]/real-estate/{properties,prospects,visits,offers,operations}` (+`/new`, `/[id]`), `/real-estate/settings` | ✅ real — `hub_028`. Depends on `crm` |
| Knowledge / Finance / Legal / HR / ERP / Logistics / Projects / Procurement / Analytics | various | ❌ scaffold via catch-all ComingSoon — nav entries only, no real pages |

Sector CRM recovery (PR #13, `hub_025`–`hub_033`, 17 `hub.*` tables, all FORCE RLS, no grants to `anon`/`authenticated`): see
`docs/plans/sector-crm-recovery-plan.md` and `docs/qa/sector-crm-recovery.md`. Demo data in the **shared production DB** was
created by hand on 2026-12-15 (all rows prefixed `[Demo]`; tenants `grand-vista-hotel`, `novatech-msp` and `demo-real-estate`);
`pnpm db:seed` does **not** create `demo-real-estate`. Backup tables `hub.bak_20261215_*` still exist (delete only with the owner's go-ahead).

**Rule for this wave (0006):** a nav entry a seeded tenant can see must never 404 — ship the page,
ship a "coming soon" scaffold, or gate the entry out.

## Shipped architecture (post ADR-001)

- **Hosting:** Vercel (`ai-operations-hub-zeta.vercel.app`), root dir `apps/web`, Next.js 15 App Router (RSC + interactive islands).
- **DB/Auth/Storage:** Supabase (Postgres 16 + pgvector). Auth: production has run **`AUTH_MODE=entra`** since 2026-12-15 (T-1054 cutover executed on the owner's express order; evidence in `docs/qa/T-1054-cutover.md`, runbook `docs/runbooks/cutover-entra.md`). Login needs a `hub.user` plus an active `hub.membership`; the access gate (`ACCESS_KEY`) is still required first. **Pending:** CTO security review (P1) of ADR-006, so T-1054 stays unchecked; the rest of the cutover checklist (logout, foreign tenant, `unknown_user`, logs) is not yet verified. Rollback = `AUTH_MODE=demo` + redeploy (this reopens full-owner access for anyone holding the gate key). `AUTH_MODE=demo` remains the default when the variable is unset (local/dev): `getSession()` returns `['*']` / `demo-user` and the client-supplied `tenantSlug` is not enforced there (OQ-012/OQ-017). Entra app registration, redirect URIs and secrets live in the owner's Entra tenant and Vercel env vars (never in the repo); the Entra client secret expires 2027-12-15. Groundwork: spec 0009, ADR-006, `supabase/migrations/hub_012_real_auth.sql`, pinned `next-auth@5.0.0-beta.32`, Zod config in `apps/web/src/lib/auth-config.ts`.
- **Background jobs:** **Postgres queue + `pg_cron`**, NOT BullMQ/Redis/Railway. `hub.workflow_run.status` is the queue; `pg_cron` → `pg_net` POSTs to `/api/cron/workflow-runner` (HMAC-authed) every minute; retry/backoff, circuit breaker, zombie reaper, `/api/health/cron`. Full rationale in `specs/adr/ADR-001-postgres-queue-pg-cron.md`. (Older spec text mentioning BullMQ/Railway/S3/AWS-ECS is superseded by ADR-001.)
- **AI:** provider-agnostic gateway `@hub/ai` → Anthropic (`claude-haiku-4-5` default). Every call is cost-tagged in `ai_cost_ledger`, rate-limited per tenant, and audited.
- **Connection:** Supabase pooler port 6543 (transaction mode) → all `postgres.js` clients set `prepare: false`.

## Reliability & security envelope (M-HARD, spec 0007)

- **Security headers everywhere.** `apps/web/src/lib/security-headers.ts` defines the baseline set (CSP, HSTS, `X-Frame-Options: DENY`, nosniff, Referrer-Policy, Permissions-Policy); `next.config.ts` applies it to `/:path*` so error/404 pages carry it too. Changing a header? Update the pinned contract test (`security-headers.test.ts`). CSP `connect-src` must list any new browser-reachable host (Anthropic is server-side only — never add it there).
- **No naked failures.** The App Router has `global-error.tsx` (root), `app/[tenantSlug]/error.tsx` (recoverable, shows the `digest` as a trace id, **never a stack trace**), a branded `not-found.tsx`, and `loading.tsx` skeletons. A new data-fetching route should ship its own `loading.tsx`; never let a raw Next error screen reach a tenant.
- **One auth seam.** `getSession()` in `apps/web/src/lib/auth.ts` is **async** and driven by `AUTH_MODE` (default `demo`): `demo` produces the demo owner `['*']` (only in `auth-session.ts` → `demoSession`); `entra` resolves Auth.js cookie → `hub.session` (token **hash**) → `hub.membership` of the requested tenant → role permissions, deny-by-default. In `entra` mode `permissionProcedure` resolves the session for the `tenantSlug` in the input (`ctx.sessionFor`) and rejects non-members with `FORBIDDEN` before any handler runs; the Copilot stream route does the same. Do not reconstruct permissions inline. Production is already on `entra` (see above); any rollback or change of `AUTH_MODE` needs the owner's express order.
- **Structured logs.** Server errors log one-line JSON via `apps/web/src/lib/log.ts` (`newTraceId`, bounded error serialization). The tRPC handler logs `INTERNAL_SERVER_ERROR` only; the id a user sees equals the id in the logs. Never log PII/record content — ids, statuses, durations only.

## Database layout — shared Supabase project (do not get this wrong)

Supabase project `focgfmhgfmhmcbywwsej` (eu-west-1) is a **Hobby plan (max 2 projects)** **shared
with other, unrelated apps** (Ticket System, …) that own `public` and other schemas.

- **Every table of this project lives in the Postgres schema `hub`** (`pgSchema('hub')` in Drizzle) — the namespace alias that isolates us.
- **Never create, read, or migrate tables outside `hub`.** A table in `public` is a collision risk with the other apps.
- Migrations, RLS policies, `rls-check`, seeds target `hub.*` only. `pg_cron`/`pg_net` are database-global (shared); our only job is `workflow-runner` — do not touch jobs you did not create.

## Hard constraints

- **The app DB role has BYPASSRLS.** RLS alone does not scope queries from the app. Every query (including by-id lookups and updates) must also filter by `tenant_id` explicitly; `tenantId` is a mandatory argument of repository functions. Integration tests that prove it run as that role (`dashboard-isolation`, `by-id-isolation`).

- **Tenant isolation via Postgres RLS.** Every tenant-scoped query runs inside a tx with `SET LOCAL app.tenant_id` (use `withTenant()`). Cross-tenant reads are P0 security defects.
- **No industry branching in code.** All variation is data (`config/*.json` + DB). Reject any `industry ===` / `switch (industry)` in feature code.
- **AI only via `@hub/ai`.** No direct provider SDK imports in features (lint enforces this outside `packages/ai/**`).
- **Every mutation is audited.** Write to `audit_log` in the same transaction as the change.
- **Config is validated.** Every `config/*.json` loads through a Zod schema at boot; invalid config fails startup loudly. Every `requiredPermission` in a manifest must exist in `config/rbac.json`.
- **Design tokens only.** Tailwind + `design/tokens.json`; no hardcoded hex in components.

## Repo map

```
specs/            SDD contract (0000 overview → 0010 CRM) + adr/ + OPEN-QUESTIONS.md
docs/plans/       technical plans (e.g. T-1053 auth plan)
supabase/         migrations/ (hub_012, hub_020–033) + baseline/hub_structure.sql (used by CI and local throwaway DBs)
scripts/          ci-db-init.sh (refuses non-local hosts)
config/           module.registry.json · industry.templates.json · nav.order.json · rbac.json (Zod-validated)
design/           tokens.json (design system source of truth)
apps/web/         Next.js app — src/app (routes), src/server (tRPC), src/lib (db/ai/workflow/crm), src/middleware.ts (gate), e2e/ (Playwright)
packages/db/      Drizzle schema, queries, RLS policies, rls-check, seed  (schema 'hub')
packages/ai/      @hub/ai gateway (complete/stream/embed/extract), cost, workflow engine
packages/modules/ ModuleManifest, registry, resolveNavigation()
packages/core/    config loader, rbac (hasPermission), i18n
packages/ui/      shared components (design tokens)
packages/workflow/ workflow DAG schema, engine, reference workflow
```

## Commands

```bash
pnpm verify     # typecheck + lint + test + rls-check — must pass before any commit
pnpm test       # vitest
pnpm rls-check  # RLS introspection + cross-tenant red-team
pnpm db:seed    # 3 demo tenants: grand-vista-hotel, novatech-msp, lex-partners-legal
```

Local full `verify` (never against the shared project): start a throwaway Postgres with pgvector, set
`DATABASE_URL=postgresql://postgres@127.0.0.1:<port>/postgres?sslmode=disable` (without `sslmode=disable` the
integration tests fail on TLS), run `scripts/ci-db-init.sh` (baseline) and `pnpm db:seed` (`rls-check` needs ≥ 2
tenants), then `pnpm verify`. Without `DATABASE_URL` the 3 `*.integration.test.ts` files are skipped and `rls-check` fails.

## Stop conditions

Halt and append to `specs/OPEN-QUESTIONS.md` (do not improvise) when:
- A spec section is `DRAFT` or missing for what you're about to build.
- Two spec files disagree (and it isn't already resolved by an ADR).
- A task needs a third-party credential or a decision not in the spec.
