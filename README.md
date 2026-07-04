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
| DB | PostgreSQL 16 + `pgvector` | Relational + RLS multi-tenancy + embeddings in one engine |
| ORM | Drizzle ORM | Typed SQL, migration-first, RLS-friendly |
| API | tRPC (internal) + REST/OpenAPI (external + integrations) | Typed internal calls, standard external contract |
| Auth | Auth.js + WorkOS (SSO/SAML/SCIM) | Enterprise SSO from day one |
| UI | Tailwind + shadcn/ui + Radix | Matches the design system tokens in `/design` |
| Jobs | BullMQ + Redis | Workflow runs, OCR, ingestion |
| AI | Provider-agnostic gateway (`@hub/ai`) — Anthropic + OpenAI | Swap models per agent; cost tracking |
| Infra | Docker + Terraform, deploy to AWS ECS Fargate | Reproducible, tenant-scaled |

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
pnpm db:up          # docker postgres + redis
pnpm db:migrate     # apply drizzle migrations + RLS policies
pnpm db:seed        # seed 3 demo tenants (Hotel, IT, Legal)
pnpm dev            # next dev
pnpm verify         # typecheck + lint + test + rls-check  (must pass before any commit)
```

## License

Proprietary. © AI Operations Hub.
