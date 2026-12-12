# AGENTS.md — Operating manual for autonomous coding agents

> Single normative repository manual for coding agents, including Claude Code and Codex.
> Governance reference: VIDAL Harness candidate revision [0645d8b](https://github.com/vidal-renao/vidal-harness-template/tree/0645d8ba03c683475e7ad07189b30677ad32b0c4), adopted here only as documentary guidance on 2026-12-12.
> Explicit owner authorizations and applicable safety restrictions govern actions. Accepted product specs and superseding ADRs govern product behavior; this manual governs engineering execution. If these conflict, stop and ask; do not silently change the product. No automatic sync or operational Bootstrap.

## What this is

**AI Operations Hub** — one multi-tenant, AI-native operations platform that reshapes itself per
company through **configuration, not code forks**. A hotel, an IT/MSP and a real-estate company run the *same
build* with different modules, menus, permissions, and AI agents, all derived at runtime from a
tenant row (`activeModules`) + `config/*.json`. Vision: *"One platform. Every industry. Configured,
not customized."* Full product intent in `specs/0001-spec.md`.

You are a senior engineer, not a code generator: prefer fewer, correct, tested changes over volume.

## SDD workflow (Spec-Driven Development)

```
SPEC/EARS → QA → APPROVED PLAN → TASKS → RED → GREEN → VERIFY → CHECK OFF → MEMORY
```

1. **SPEC** — `specs/0001-spec.md` (product) is *what/why*; `0002-architecture.md` is *how*. Never contradict them; if code and spec disagree, the spec wins and the code is a bug.
2. **PLAN** — `specs/0004-plan.md` is milestone order. `specs/0006-improvements.md` is the current audit-driven wave.
3. **TASKS** — `specs/0005-tasks.md` is the atomic unit; use the approved active phase and at most ten new tasks per phase. Take the first pending task within approved scope; do not restart historical or superseded tasks.
4. **IMPLEMENT** — for behavior changes, reproduce the failure (RED), then implement the smallest change (GREEN). Document requirements QA before plan approval; use appropriate documentary checks for docs-only changes.
5. **VERIFY** — `pnpm verify` (typecheck + eslint + vitest + `rls-check`) MUST pass.
6. **CHECK OFF** — mark the product task done in `0005-tasks.md` with the commit SHA only after full verification. One task per commit; don't batch silently. Record evidence, blockers and next step in MEMORY.md. A separately approved documentation-only commit may use documentary QA; it never closes a product task or waives `pnpm verify`.

Architecture-level decisions are recorded as ADRs in `specs/adr/` (e.g. ADR-001 = the queue pivot).

## Section map — audited against the checkout on 2026-11-29

The dynamic menu (`resolveNavigation`) is complete, but most destinations are not built yet. Know
what exists before you touch it:

| Area | Route | State |
|---|---|---|
| Access gate | `/gate` | Legacy environment diagnostics when Supabase is unconfigured. It grants no application identity. |
| Dashboard | `/app/[tenant]/dashboard` | Live tenant-scoped metrics and activity (T-0906), DB validation pending in this environment |
| ITSM Tickets | `/app/[tenant]/itsm/tickets` (+`/new`, `/[id]`) | ✅ real — the reference module |
| ITSM Assets | `/app/[tenant]/itsm/assets` | ❌ not built (entity exists) |
| Copilot | `/app/[tenant]/ai/copilot` | ✅ real — streaming, grounded |
| Workflows | `/app/[tenant]/ai/workflows` (+`/[id]`) | ✅ real — builder + runs (Postgres queue) |
| AI Agents | `/app/[tenant]/ai/agents` | Builder, test panel and analytics implemented (M6a) |
| Marketplace | `/app/[tenant]/marketplace` | ✅ real — activate/deactivate modules |
| Admin (Users/Audit/Settings) | `/app/[tenant]/admin/*` | Audit UI implemented (T-0905), remaining screens scaffolded (M7) |
| Documents | `/app/[tenant]/documents` | Upload, processing and retrieval implemented (M6b), external-service validation pending here |
| CRM contacts and companies | `/app/[tenant]/crm/contacts`, `/crm/accounts` | Lists, search, forms and tenant-scoped API implemented locally. Supabase integration pending. |
| CRM deals / Knowledge / Finance / Hotel / Legal / HR / ERP / Logistics / Projects / Procurement / Analytics | various | Manifest and navigation with catch-all coming-soon screens |

**Rule for this wave (0006):** a nav entry a seeded tenant can see must never 404 — ship the page,
ship a "coming soon" scaffold, or gate the entry out.

## Shipped architecture (post ADR-001)

- **Hosting:** Vercel (`ai-operations-hub-zeta.vercel.app`), root dir `apps/web`, Next.js 15 App Router (RSC + interactive islands).
- **DB/Auth/Storage:** Supabase (Postgres + pgvector). Supabase Auth is implemented locally with verified server sessions and one company per user, according to ADR-007. Remote integration remains pending environment configuration.
- **Background jobs:** **Postgres queue + `pg_cron`**, NOT BullMQ/Redis/Railway. `hub.workflow_run.status` is the queue; `pg_cron` → `pg_net` POSTs to `/api/cron/workflow-runner` (HMAC-authed) every minute; retry/backoff, circuit breaker, zombie reaper, `/api/health/cron`. Full rationale in `specs/adr/ADR-001-postgres-queue-pg-cron.md`. (Older spec text mentioning BullMQ/Railway/S3/AWS-ECS is superseded by ADR-001.)
- **AI:** provider-agnostic gateway `@hub/ai` → Anthropic (`claude-haiku-4-5` default). Every call is cost-tagged in `ai_cost_ledger`, rate-limited per tenant, and audited.
- **Connection:** Supabase pooler port 6543 (transaction mode) → all `postgres.js` clients set `prepare: false`.

## Reliability & security envelope (M-HARD, spec 0007)

- **Security headers everywhere.** `apps/web/src/lib/security-headers.ts` defines the baseline set (CSP, HSTS, `X-Frame-Options: DENY`, nosniff, Referrer-Policy, Permissions-Policy); `next.config.ts` applies it to `/:path*` so error/404 pages carry it too. Changing a header? Update the pinned contract test (`security-headers.test.ts`). CSP `connect-src` must list any new browser-reachable host (Anthropic is server-side only — never add it there).
- **No naked failures.** The App Router has `global-error.tsx` (root), `app/[tenantSlug]/error.tsx` (recoverable, shows the `digest` as a trace id, **never a stack trace**), a branded `not-found.tsx`, and `loading.tsx` skeletons. A new data-fetching route should ship its own `loading.tsx`; never let a raw Next error screen reach a tenant.
- **One auth seam.** `getSession()` verifies Supabase identity and reads the assigned company and permissions. Each data entry point checks membership and its required permission. New company registration stores its Owner role inside that company. There is no demo-owner fallback. See ADR-007 and 0010.
- **Structured logs.** Server errors log one-line JSON via `apps/web/src/lib/log.ts` (`newTraceId`, bounded error serialization). The tRPC handler logs `INTERNAL_SERVER_ERROR` only; the id a user sees equals the id in the logs. Never log PII/record content — ids, statuses, durations only.

## Database layout — shared Supabase project (do not get this wrong)

Supabase project `focgfmhgfmhmcbywwsej` (eu-west-1) is a **Hobby plan (max 2 projects)** **shared
with other, unrelated apps** (Ticket System, …) that own `public` and other schemas.

- **Every table of this project lives in the Postgres schema `hub`** (`pgSchema('hub')` in Drizzle) — the namespace alias that isolates us.
- **Never create, read, or migrate tables outside `hub`.** A table in `public` is a collision risk with the other apps.
- Migrations, RLS policies, `rls-check`, seeds target `hub.*` only. `pg_cron`/`pg_net` are database-global (shared); our only job is `workflow-runner` — do not touch jobs you did not create.

## Hard constraints

- **Tenant isolation via Postgres RLS.** Every tenant-scoped query runs inside a tx with `SET LOCAL app.tenant_id` (use `withTenant()`). Cross-tenant reads are P0 security defects.
- **No industry branching in code.** All variation is data (`config/*.json` + DB). Reject any `industry ===` / `switch (industry)` in feature code.
- **AI only via `@hub/ai`.** No direct provider SDK imports in features (lint enforces this outside `packages/ai/**`).
- **Every mutation is audited.** Write to `audit_log` in the same transaction as the change.
- **Config is validated.** Every `config/*.json` loads through a Zod schema at boot; invalid config fails startup loudly. Every `requiredPermission` in a manifest must exist in `config/rbac.json`.
- **Design tokens only.** Tailwind + `design/tokens.json`; no hardcoded hex in components.

## Definition of Done (per task)

- [ ] Types are strict — no `any`, no `@ts-ignore` without a `// SAFETY:` note.
- [ ] `pnpm verify` passes (typecheck + eslint + vitest + `rls-check`).
- [ ] New tenant-scoped tables ship with an RLS policy **and** a failing-cross-tenant test.
- [ ] New API procedures have Zod input/output schemas.
- [ ] User-facing strings go through the i18n layer (ES + EN).
- [ ] The relevant task in `specs/0005-tasks.md` is checked off with the commit SHA.

## Code conventions

- **Language:** TypeScript strict everywhere. React Server Components by default; `"use client"` only when interactive.
- **Data access:** only through `@hub/db` repositories. No raw SQL in the web app. No ORM calls in React components — go through a tRPC procedure or server action.
- **Validation:** Zod at every boundary (API input, env vars, config file loading, LLM structured output).
- **AI calls:** only through `@hub/ai` gateway. Never import an LLM SDK directly in feature code. Every call passes `tenantId`, `agentId`, and a `costTag` for the cost ledger.
- **Errors:** typed `Result`/`TRPCError`; never throw raw strings. Log with `tenantId` + `traceId`, never with PII in the message.
- **Styling:** Tailwind + tokens from `design/tokens.json`. Never hardcode a hex that exists as a token.
- **Naming:** files `kebab-case`, types `PascalCase`, tRPC routers `camelCase`. DB tables `snake_case`, always prefixed by domain (`itsm_ticket`, `crm_contact`).

## The dynamic menu (do not get this wrong)

The sidebar is rendered from `resolveNavigation({ tenant, user })` in `packages/modules`. It:
1. Loads the tenant's `activeModules`.
2. For each active module, reads its `manifest.nav` entries.
3. Filters each entry by the user's permissions (`rbac.json` + tenant role assignments).
4. Orders sections by the stable global order in `config/nav.order.json` (Dashboard → primary objects → AI → Administration), so muscle memory transfers across industries.

There is **no per-industry menu file**. Industry only selects *which modules are active by default*.

Every `requiredPermission` a manifest nav entry references **must exist in `config/rbac.json`** — a
manifest may not reference an undefined permission (enforced by a test in `pnpm verify`). A nav entry
a seeded tenant can see must resolve to a real screen, never a 404 (ship it, scaffold "coming soon",
or gate it out). See `AGENTS.md` for the full section map (what is real vs scaffolding) and the
shipped architecture (Postgres queue + pg_cron per ADR-001, not BullMQ/Railway).

## Security checklist (run mentally on every PR)

- Does this query set `app.tenant_id`? Is the table RLS-protected?
- Does this endpoint check the caller's permission, not just their authentication?
- Are AI prompts constructed with tenant-scoped retrieval only?
- Are secrets read from env/secret-manager, never committed?
- Is every mutation written to the audit log?

- Preserve the spec-first rule: no invented requirements or premature abstraction/modules; build the registry and one real module (ITSM) end-to-end before generalizing.
- Stop and add questions with context and a recommended option to `specs/OPEN-QUESTIONS.md`; the human CTO reviews them. Never merge a cross-tenant security defect.

## Repo map

```
specs/            SDD contract (0000 overview → 0006 improvements) + adr/ + OPEN-QUESTIONS.md
config/           module.registry.json · industry.templates.json · nav.order.json · rbac.json (Zod-validated)
design/           tokens.json (design system source of truth)
apps/web/         Next.js app — src/app (routes), src/server (tRPC), src/lib (db/ai/workflow), src/middleware.ts (gate)
packages/db/      Drizzle schema, queries, RLS policies, rls-check, seed  (schema 'hub')
packages/ai/      @hub/ai gateway (complete/stream/embed/extract), cost, workflow engine
packages/modules/ ModuleManifest, registry, resolveNavigation()
packages/core/    config loader, rbac (hasPermission), i18n
packages/ui/      shared components (design tokens)
```

## Commands

```bash
pnpm verify     # required before product-task closure; use only an authorized isolated DB
pnpm test       # vitest
pnpm rls-check  # RLS introspection + cross-tenant red-team
pnpm db:seed    # MUTATING; only explicitly authorized disposable development DB
```

## Stop conditions

Halt and append to `specs/OPEN-QUESTIONS.md` (do not improvise) when:
- A spec section is `DRAFT` or missing for what you're about to build.
- Two spec files disagree (and it isn't already resolved by an ADR).
- A task needs a third-party credential or a decision not in the spec.

## VIDAL execution and safety

- Start by reading MEMORY.md, relevant local instructions, approved EARS/spec, plan, ADR and tasks; verify branch, commit and Git status. Preserve uncommitted work and specific contracts. Do not overwrite or auto-sync rules.
- One principal agent by default, medium reasoning or available equivalent; low for routine work, high for SQL/RLS, identity, security and complex architecture. Extra high only for critical blockers after two reasoned attempts when available and budget permits. No extra-cost mode or purchase without approval.
- Delegate real independent/specialized work only, at most two simultaneous subagents unless an explicitly approved justified exception. Define objective, requirement, files, write boundaries, QA and concise evidence. Avoid overlapping writes; use isolated worktrees where appropriate. No simulated independent review or claimed unavailable tools.
- Keep deterministic logic in existing package boundaries, separate AI proposals validated with Zod, no automatic legal/medical declarations; express uncertainty. Human approval governs development, sensitive external actions and production. Product automation approval scope remains OPEN (OQ-003); preserve existing approved workflows without new behavior.
- Least privilege; secrets outside code, logs and reports. Separate Local, Preview, Staging and Production. Never execute seed, migration, deployment, remote mutation or CI changes without explicit approval and verified target. The existing CI seed destination is unverified; do not trigger it for this integration. RLS from migrations; do not bypass the missing baseline guard.
- Gate 0: approved real anonymized cases. Gate 1: human MVP/test review; T-1054 remains mandatory for auth cutover. Before Production verify recoverable backup, migrations, RLS, variables, read-only connectivity, tests, authenticated Preview, rollback and health; obtain separate authorization.
- Do not claim implemented/tested/deployed without evidence. Use actual metrics, bounded logs and relevant context only. Stop for critical risk, substantial decisions, unavailable credentials or additional cost. Silence is not approval.
- [Central Playbook](https://github.com/vidal-renao/vidal-harness-template/blob/0645d8ba03c683475e7ad07189b30677ad32b0c4/PLAYBOOK_HARNESS_VIDAL_ECOSYSTEM.md) and [execution guide](https://github.com/vidal-renao/vidal-harness-template/blob/0645d8ba03c683475e7ad07189b30677ad32b0c4/docs/guide/execution.md) are references on demand, not authorization to run the generator or activate candidate profiles, MCP, hooks or CI. If unavailable, use local rules and report gaps.

## Harness VIDAL adaptado al proyecto

La revisión solicitada por el propietario usa el harness de `vidal-renao/vidal-harness-template`. Leer `MEMORY.md`, `docs/spec/ears.md`, `docs/plan/architecture.md` y `docs/tasks/phase-1.md` al continuar esta revisión. `/specs` y sus ADR mantienen los contratos del producto. Trabajar sobre una tarea de la revisión cada vez y vincularla a su requisito original. Para correcciones de comportamiento, reproducir el fallo con una prueba, implementar el cambio mínimo y verificar la regresión. Actualizar MEMORY.md con resultados y bloqueos reales. Mantener pendientes Gate 0 hasta validar casos reales y Gate 1 hasta la revisión humana del MVP y pruebas. La producción requiere Gate 1 y los gates específicos existentes, incluido T-1054. Usar modelos y herramientas disponibles en la sesión. La configuración MCP de la plantilla requiere activación y credenciales propias.

## Alcance actual confirmado por el propietario

Supabase Auth sustituye a Microsoft Entra en la primera versión. Cada usuario pertenece a una sola empresa. Los sectores iniciales son hoteles, inmobiliarias y servicios informáticos/MSP. Leer `specs/0010-sector-crm.md` y `specs/adr/ADR-007-supabase-auth-sector-crm.md` antes de implementar autenticación o CRM. El propietario confirmó autorregistro y proyecto Supabase compartido. El alcance ampliado está en `specs/0011-crm-delivery.md`. Las reglas de negocio pendientes deben consultarse al propietario. Registrar respuestas inequívocas antes de cambiar comportamiento.
