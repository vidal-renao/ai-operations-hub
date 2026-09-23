# 0002 — Architecture

**Status:** APPROVED · **Owner:** Software Architect · **Last updated:** 2026-09-23

> **Current truth:** ADR-001 defines the Postgres queue + `pg_cron` runner. ADR-007 supersedes the
> earlier demo-gate/Auth.js/Entra baseline: customer authentication is Supabase Auth email/password
> with verified email and secure HttpOnly cookies. Enterprise SSO remains additive.

## 0. Deployment stack (DECIDED)

| Concern | Choice | Notes |
|---|---|---|
| Hosting (web) | **Vercel** | Next.js app + serverless API routes; preview deploys per PR |
| Database | **Supabase Postgres 16 + pgvector** | RLS is native here — the platform is built on it; schema `hub` (shared project) |
| Auth | **Supabase Auth email/password** (ADR-007) | Verified email; server-managed HttpOnly access/refresh cookies; tenant authority from `hub.membership` + `hub.role`; enterprise SSO additive |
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
        ├── packages/db       → Drizzle schema, repositories, RLS verification
        ├── packages/ui       → shadcn-based component library (tokens from /design)
        └── packages/core     → auth, rbac, audit, config loader, i18n

Supabase → Postgres 16 (+pgvector) · Auth · Storage · Edge Functions + pg_cron
(M5) pg_cron → serverless /api/cron/workflow-runner: claims hub.workflow_run rows (ADR-001)
```

## 2. Multi-tenancy (the core decision)

- **Model:** shared Supabase database, dedicated application schema `hub`, **Row-Level Security** keyed on `tenant_id`.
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

**Supabase Auth email/password** is the customer baseline (ADR-007): verified email, recovery/reset,
server-side token verification, Secure/HttpOnly session cookies and server-side tenant membership
resolution. A URL tenant slug never grants authority. RBAC is driven by `config/rbac.json` plus
tenant role assignments. Browser mutations enforce same-origin checks; machine endpoints use
dedicated boundaries (cron HMAC, scoped hashed API keys, Stripe signature verification).

Secrets live only in server deployment configuration. The Supabase service-role key never reaches
the browser. Tenant tables use ENABLE + FORCE RLS and `withTenant()`; global identity/operational
tables are deny-by-default to API roles. Audit, cost and provider evidence must never be fabricated.
PII/content is excluded from structured logs. Data residency is single Supabase region in v1,
pluggable later.

## 7. Observability

W3C trace-context propagation, structured logs, per-tenant AI cost dashboards and workflow/cron health checks are shipped. OTLP/OpenTelemetry export to an external collector remains a launch-environment configuration item and must not be claimed complete until verified.

## 8. Why these choices

Postgres RLS gives strong isolation without per-tenant DBs (scales to 10k tenants). Modular monolith keeps velocity high early while preserving extraction seams. A provider-agnostic AI gateway prevents lock-in and centralizes cost/audit — the two things enterprises actually ask about.
