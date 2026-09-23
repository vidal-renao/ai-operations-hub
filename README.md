# AI Operations Hub

> Multi-tenant, AI-native operations platform. One codebase, one deployment — reshaped per company by **industry template + activated modules + role/permissions**.

This repository is built using **Spec-Driven Development (SDD)**. The specification in [`/specs`](./specs) is the source of truth; code is generated and reviewed *against* the spec, never ahead of it.

---

## Product in one paragraph

A company signs up, picks an **industry template** (Hotel, IT/MSP, Legal, …), and the platform activates a curated set of **business modules** from the marketplace. The navigation, dashboards, permissions, and available AI agents are all derived at runtime from a **tenant configuration**, not hard-coded per industry. AI (Copilot, Search, Workflow Builder, Agent Builder, Document Intelligence) is an ambient layer available inside every module, grounded on that tenant's own data.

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
| DB | Supabase **PostgreSQL 16 + `pgvector`** | Relational + RLS multi-tenancy + embeddings in one engine |
| ORM | Drizzle ORM | Typed SQL, migration-first, RLS-friendly |
| API | tRPC (internal) + scoped REST v1/OpenAPI (external) | Typed internal calls, hashed tenant API keys, rate limiting |
| Auth | **Supabase Auth email/password** + verified-email onboarding; enterprise SSO remains additive | Managed password custody, secure HttpOnly session cookies, tenant authorization from `hub.membership` + `hub.role` |
| UI | Tailwind + design tokens (`/design`) | Responsive shell, EN/ES/DE production flows, accessibility baseline |
| Jobs | **Postgres queue + `pg_cron`** (see `specs/adr/ADR-001`) | No extra infra; the DB is the queue, cron drives a serverless runner |
| AI | Provider-agnostic gateway (`@hub/ai`) — Anthropic (`claude-haiku-4-5`) | Swap models per agent; cost-tagged + audited |
| Infra | **Vercel** (web) + **Supabase** (DB/auth/storage) + GitHub Actions | Serverless, auto-deploy, `pnpm verify` in CI |

## Repository layout

```
/specs           → SDD specifications (source of truth)
/design          → design tokens + component contracts (from the design doc)
/apps/web        → Next.js app (UI + tRPC + REST)
/packages/db     → Drizzle schema, tenant query layer, RLS verification
/packages/ai     → AI gateway, embeddings, agent runtime
/packages/modules→ module registry + per-module manifests
/packages/ui     → shared component library
/supabase        → reproducible hub bootstrap + versioned Supabase migrations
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
pnpm db:migrate     # authoritative schema migration path: supabase db push + RLS apply
pnpm db:seed        # seed 3 demo tenants (grand-vista-hotel, novatech-msp, lex-partners-legal) — needs DATABASE_URL
pnpm dev            # next dev
pnpm verify         # typecheck + lint + test + rls-check  (must pass before any commit)
pnpm acceptance:v1  # strict read-only v1 acceptance gate; stays non-zero while external/live criteria are pending
pnpm perf:load       # authenticated load harness; requires explicit real credentials
pnpm rls-check      # RLS introspection + cross-tenant red-team
```

> Product tables live in Supabase schema `hub`. For a brand-new Supabase project, apply
> `supabase/bootstrap/hub_schema.sql` once, then use `pnpm db:migrate` for the normal versioned
> migration history. Existing production remains governed by Supabase migration history. See
> `supabase/bootstrap/README.md` and `AGENTS.md` → "Database layout".

## License

Proprietary. © AI Operations Hub.
