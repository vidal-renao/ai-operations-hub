# 0002 — Architecture

> Decisión actual del propietario, 2026-11-29. Supabase Auth, una empresa por usuario y CRM para hoteles, inmobiliarias e IT/MSP. `specs/0010-sector-crm.md` y ADR-007 sustituyen las referencias Entra y acceso multiempresa del mismo usuario en esta fase.

**Status:** APPROVED · **Owner:** Software Architect · **Last updated:** 2026-11-29

> **ADR-001 supersedes the background-jobs row below.** M5 shipped a **Postgres queue + `pg_cron`**
> (the DB is the queue; a serverless runner is driven by cron), NOT BullMQ/Redis + a Railway/Fly
> worker. Auth is demo-mode (access gate) until SSO (T-0105). See `specs/adr/ADR-001-postgres-queue-pg-cron.md`.

## 0. Deployment stack (DECIDED)

| Concern | Choice | Notes |
|---|---|---|
| Hosting (web) | **Vercel** | Next.js app + serverless API routes; preview deploys per PR |
| Database | **Supabase Postgres 16 + pgvector** | RLS is native here — the platform is built on it; schema `hub` (shared project) |
| Auth | Demo-mode access gate today → **Auth.js v5 + Microsoft Entra ID** at T-0105 (ADR-006 supersedes the Supabase Auth line below — 0002 §6, `0009-real-auth.md`) | Sessions persisted in `hub.session`, not stateless-JWT-only |
| File storage | **Supabase Storage** | replaces S3 for documents |
| Background jobs | **Postgres queue (`hub.workflow_run`) + `pg_cron` → serverless `/api/cron/workflow-runner`** | ADR-001. No BullMQ/Redis, no standalone worker |
| Source control | **GitHub** | CI via GitHub Actions running `pnpm verify` |
| Repo strategy | monorepo (pnpm workspaces), Vercel root = `apps/web` | |

## 1. Shape

Modular monolith (monorepo) deployed as a Next.js app on Vercel + a Supabase backend. We do **not** start with microservices — module boundaries are enforced in code (packages + lint rules), and can be extracted later if a module needs independent scaling.

```
Vercel · apps/web (Next.js) ──┬── tRPC router (internal, typed)
                              ├── REST /api/v1 (external + integrations, OpenAPI)
                              └── React (RSC + islands)
        │
        ├── packages/modules  → registry, manifests, resolveNavigation()
        ├── packages/ai       → gateway, embeddings, agent runtime, workflow engine
        ├── packages/db       → drizzle schema, migrations, RLS policies, repositories
        ├── packages/ui       → shadcn-based component library (tokens from /design)
        └── packages/core     → auth, rbac, audit, config loader, i18n

Supabase → Postgres 16 (+pgvector) · Auth · Storage · Edge Functions + pg_cron
(M5) pg_cron → serverless /api/cron/workflow-runner: claims hub.workflow_run rows (ADR-001)
```

## 2. Multi-tenancy (the core decision)

- **Model:** shared database, shared schema, **Row-Level Security** keyed on `tenant_id`.
- Every tenant-scoped table has `tenant_id uuid not null` and an RLS policy:
  `USING (tenant_id = current_setting('app.tenant_id')::uuid)`.
- The DB layer opens each request in a transaction and runs `SET LOCAL app.tenant_id = $tenantId` **before any query**. There is no code path that queries a tenant table outside such a transaction.
- **Two connection paths, both safe:** (a) server code goes through Drizzle over the Supabase pooled connection, always inside the `SET LOCAL` tx (this is our primary path — RLS + explicit tenant setting); (b) any use of the Supabase client SDK relies on Supabase Auth JWT + policies keyed on `auth.jwt()`. v1 uses path (a) exclusively for tenant data to keep one enforcement model.
- CI `rls-check`: introspects `information_schema`, asserts every table tagged `@tenant` has RLS enabled + a policy, and runs a red-team test that tries a cross-tenant read and expects zero rows.

## 3. The module system

- A **module** = a package/folder exposing a `manifest.ts` describing: `id`, `name`, `nav[]` (entries with required permission), `entities[]`, `permissions[]`, `workflows[]`, `agents[]`, `settingsSchema`.
- `config/module.registry.json` lists installable modules + metadata + pricing tier.
- `config/industry.templates.json` maps an industry → default active module ids.
- At runtime, a tenant row stores `activeModules: string[]`. **Everything dynamic derives from this list.**
- `resolveNavigation(tenant, user)` = flatMap active module manifests' `nav`, filter by permission, order by `config/nav.order.json`.

## 4. AI gateway (`@hub/ai`)

- Provider-agnostic. `complete()`, `stream()`, `embed()`, `extract(schema)` — model chosen per agent config.
- Every call: injects tenant-scoped retrieval context, tags cost, enforces per-tenant rate limit, writes to `ai_cost_ledger` + `audit_log`.
- **Agent runtime:** an agent = config (identity, tools, docs, prompts, model, permissions, channels). Tools are typed functions gated by the *agent's* RBAC. Grounding uses pgvector retrieval scoped to `tenant_id` + the agent's allowed knowledge sources.
- **Workflow engine:** a workflow is a serialized DAG of nodes (`trigger`, `action`, `ai`, `branch`, `notify`). Runs are rows in `hub.workflow_run` (the queue); `pg_cron` drives a serverless runner that claims one with `FOR UPDATE SKIP LOCKED`, executes each step (logged), retries with backoff, and reaps zombies — see ADR-001. The visual builder edits the same JSON the engine runs.

## 5. API boundaries

- **Internal:** tRPC, end-to-end typed, used by the web UI. Zod schemas shared.
- **External:** REST `/api/v1` with OpenAPI spec (generated), API-key + scope auth, used by integrations and the marketplace.
- Integrations (SharePoint, Confluence, Notion, Drive, OneDrive) implement a common `KnowledgeSource` interface in `@hub/ai`.

## 6. Security & compliance

> **ADR-006 supersedes the line below.** T-0105 specifies **Auth.js v5 + Microsoft Entra ID**; implementation is pending
> (OIDC), not Supabase Auth — see `specs/adr/ADR-006-real-auth-authjs-entra.md` and
> `specs/0009-real-auth.md` for the decision and Current Truth.

~~**Supabase Auth** (email + OIDC/SAML for enterprise SSO).~~ **Auth.js v5 + Microsoft Entra ID** (OIDC, multi-tenant app registration). RBAC in `@hub/core` driven by `config/rbac.json` + tenant role assignments. Secrets via Vercel + Supabase env vars (validated by Zod at boot) — never committed. The Supabase **service-role key lives only in server env**, never shipped to the client; the browser only sees the anon key. Immutable audit log. PII never in logs. Data residency: single Supabase region v1, pluggable later.

## 7. Observability

OpenTelemetry traces (tenantId + traceId on every span), structured logs, per-tenant AI cost dashboards, health checks per worker queue.

## 8. Why these choices

Postgres RLS gives strong isolation without per-tenant DBs (scales to 10k tenants). Modular monolith keeps velocity high early while preserving extraction seams. A provider-agnostic AI gateway prevents lock-in and centralizes cost/audit — the two things enterprises actually ask about.
