# AI Operations Hub

> Multi-tenant, AI-native operations platform. One codebase, one deployment — reshaped per company by **industry template + activated modules + role/permissions**.

This repository is built using **Spec-Driven Development (SDD)**. The specification in [`/specs`](./specs) is the source of truth; code is generated and reviewed *against* the spec, never ahead of it.

---

## Product in one paragraph

A company signs up, picks an **industry template** (initial scope Hotel, Real Estate, IT/MSP), and the platform activates a curated set of **business modules** from the marketplace. The navigation, dashboards, permissions, and available AI agents are all derived at runtime from a **tenant configuration**, not hard-coded per industry. AI (Copilot, Search, Workflow Builder, Agent Builder, Document Intelligence) is an ambient layer available inside every module, grounded on that tenant's own data.

## Core principles (non-negotiable)

1. **Configuration over customization** — every tenant difference is a config flag or DB row, never a code fork.
2. **Multi-tenant isolation by default** — Postgres Row-Level Security (RLS) on every tenant-scoped table. No query may cross a tenant boundary.
3. **AI is an ambient layer** — Copilot reachable everywhere; never a standalone "AI page".
4. **The menu is a function**, not a file — `menu = f(industry, activeModules, role, permissions)`.
5. **Trust surfaces are first-class** — audit logs, RBAC, AI grounding indicators are product features, not afterthoughts.

## Tech stack (decided — see `specs/0002-architecture.md`)

| Layer | Choice | Why |
|---|---|---|
| Framework | Next.js 15 (App Router) + TypeScript (strict) | SSR + RSC, one repo for API + UI |
| DB | Supabase PostgreSQL + `pgvector` (confirm the source version before restoring) | Relational + RLS multi-tenancy + embeddings in one engine |
| ORM | Drizzle ORM | Typed SQL, migration-first, RLS-friendly |
| API | tRPC (internal) + REST/OpenAPI (external, planned) | Typed internal calls, standard external contract |
| Auth | Supabase Auth with verified server-side sessions and one company per user (ADR-007) | Implemented locally, remote integration pending |
| UI | Tailwind + design tokens (`/design`) | One token system, light/dark aware |
| Jobs | **Postgres queue + `pg_cron`** (see `specs/adr/ADR-001`) | No extra infra; the DB is the queue, cron drives a serverless runner |
| AI | Provider-agnostic gateway (`@hub/ai`) — Anthropic (`claude-haiku-4-5`) | Swap models per agent; cost-tagged + audited |
| Infra | **Vercel** (web) + **Supabase** (DB/auth/storage) + GitHub Actions | Serverless, auto-deploy, `pnpm verify` in CI |

## Repository layout

```
/specs           → SDD specifications (source of truth)
/design          → design tokens + component contracts (from the design doc)
/apps/web        → Next.js app (UI + tRPC + REST)
/packages/db     → Drizzle schema, migrations, RLS policies
/packages/ai     → AI gateway, embeddings, agent runtime
/packages/modules→ module registry + per-module manifests
/packages/ui     → shared component library
/config          → module.registry.json, industry.templates.json, rbac.json
CLAUDE.md        → instructions for Claude Code
AGENTS.md        → instructions for Codex / other agents
```

## Getting started (for the coding agent)

1. Read `CLAUDE.md` (or `AGENTS.md`) fully.
2. Read `specs/0000-overview.md` → `0001-spec.md` → `0002-architecture.md` → `0003-data-model.md`.
3. Work the plan in `specs/0004-plan.md` **milestone by milestone**.
4. Pick tasks from `specs/0005-tasks.md`, implement, run `pnpm verify`, check off the task.
5. Never start a milestone whose spec section is still marked `DRAFT`.

## Commands

```bash
pnpm install
pnpm db:seed        # legacy demo fixtures — needs DATABASE_SERVICE_URL on a designated development DB
pnpm db:baseline    # read-only structural inventory; needs DATABASE_SERVICE_URL
pnpm dev            # next dev
pnpm verify         # typecheck + lint + test + rls-check  (must pass before any commit)
pnpm rls-check      # RLS introspection + cross-tenant red-team
```

> Migrations are applied to the shared Supabase project (schema `hub`) via the Supabase MCP /
> SQL editor, not a local Postgres. See `AGENTS.md` → "Database layout".

## License

Proprietary. © AI Operations Hub.

## Supabase registration and company access

The current scope is recorded in `specs/0010-sector-crm.md` and ADR-007. Configure `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` and `APP_URL`. Allow the exact `/auth/callback` URL for the application origin in the shared project's Supabase redirect list while preserving other applications' settings. Registration, email confirmation, sign-in and company creation need validation against that configured project.

`DATABASE_URL` must use the application role without SUPERUSER/BYPASSRLS. `DATABASE_SERVICE_URL` is a separate server connection for identity resolution, registration, seed and privileged cron operations. CI uses secrets with those two names. Remote TLS certificates are verified. Supply a trusted CA through `NODE_EXTRA_CA_CERTS` when required by the selected connection.

`packages/db/migrations/013_*.sql` through `021_*.sql` are transactional deltas over the existing hub schema. Recover and validate the original baseline first, then check existing identity, memberships, roles and sector records before applying each pending delta to a development copy. Conflicting rows cause a failure and require review. `pnpm db:migrate` and `pnpm db:push` deliberately fail until that baseline and a reviewed migration runner are available. See [database-baseline.md](./docs/plan/database-baseline.md).

The current local tests cover session and permission boundaries, registration, SQL constraints, concurrent retries and rollback in a disposable PostgreSQL fixture. The complete Supabase schema, email delivery and production deployment remain pending their configuration and integration checks.

## CRM and sector deliveries

The expanded three-sector scope is in `specs/0011-crm-delivery.md`. Contacts and customer companies share a tenant-scoped CRM with search, pagination, creation, details, editing and optional same-company associations. Opportunities, tasks and visible reminders use the same permission and tenant boundary. Account/contact activity is paginated. Existing documents can be linked with both CRM and document permissions. CRM management implies viewing CRM records, while viewing grants consultation.

The sector modules add contracts, SLA configuration, budgets and scheduled service for IT/MSP, property and offer flows for real estate, and guest, room and reservation flows for hotels. They use separate module settings and tenant-scoped tables. Business rules and current delivery state are documented in the approved spec and `docs/plan/`. Inspect the shared schema and configure privileges for the runtime role before applying deltas to a development copy. Local PostgreSQL tests validate selected API flows, direct SQL RLS, cross-company foreign keys and rollback when audit insertion fails. Remote Supabase tests remain pending configuration.

The test runner uses Vitest 4.1.12 and Vite 6.4.5 through the root `vitest.config.ts`. `pnpm test` and `pnpm verify` remain the verification entry points.

The build uses the original Public Sans and IBM Plex Mono font binaries bundled with their licenses and source hashes in `apps/web/src/app/fonts`. It completes without a Google Fonts build-time download. `pnpm verify` still requires runtime and service database connections to run its RLS check. The complete Supabase baseline and the live Auth, Storage and email flows remain to be validated.
