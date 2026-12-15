# 0005 — Tasks

**Status:** APPROVED · **Owner:** CTO · **Last updated:** 2026-12-11

> **2026-12-11 sync:** M0/M1 boxes below were reconciled against the repo at HEAD `0195ec4` (evidence = files/tests present and `pnpm verify` green locally on PG16, see `MEMORY.md`). Their original commit SHAs are not recoverable from this (shallow) clone, so they carry an *evidence* note instead of a SHA. "Verified" here means local verification; GitHub Actions status is Unknown (no free minutes).
>
> Atomic, checkable. Take the top unchecked task **in the current milestone**. Reference the requirement ID it satisfies. Check off with the commit SHA. Run `pnpm verify` before checking off.

## M0 — Foundations
- [x] T-0001 Init pnpm monorepo (`apps/web`, `packages/*`) with TS strict base config. — _evidence: `pnpm-workspace.yaml`, `tsconfig.base.json` (strict), `apps/web` + `packages/*`._
- [x] T-0002 ESLint + Prettier + import-boundary rule (a module package may not import another module's internals). — _evidence: `eslint.config.mjs` (`no-restricted-imports` boundary rules), Prettier; `pnpm lint` green._
- [x] T-0003 Vitest + example test; `pnpm verify` = `typecheck && lint && test`. — _evidence: `vitest.workspace.ts`; `pnpm verify` = typecheck + lint + test + rls-check._
- [x] T-0004 Provision Supabase project (Postgres 16 + `vector` extension); wire `DATABASE_URL` / pooled URL; `supabase link`. — _evidence: shared project `focgfmhgfmhmcbywwsej` in use (migrations hub_020–022 applied, see MEMORY); `supabase link` not verified here._
- [x] T-0005 Drizzle setup + first migration runner; `pnpm db:migrate`. — _evidence: `packages/db/src/migrate.ts`, `supabase/migrations/`, `pnpm db:migrate`._
- [x] T-0006 `@hub/core` config loader: load `config/*.json`, validate with Zod, fail boot on invalid. (NFR: config validated) — _evidence: `packages/core/src/config` loader + `loader.test.ts` (7 tests)._
- [x] T-0007 GitHub Actions CI running `pnpm verify` on PR. — _evidence: `.github/workflows/ci.yml` (push/PR on main, runs `pnpm verify` on ephemeral PG); Actions run status Unknown._

## M1 — Tenancy & auth  (NFR-SEC-01/02)
- [x] T-0101 Tables: `organization`, `user`, `membership`, `role` (Drizzle). — _evidence: `packages/db/src/schema/{organization,user,membership,role}.ts`._
- [x] T-0102 RLS helper: generate `ENABLE/FORCE RLS` + `tenant_isolation` policy for every `@tenant` table. — _evidence: `packages/db/src/rls/apply.ts`; `rls-check` verifies ENABLE+FORCE RLS and `tenant_isolation` on every @tenant table._
- [x] T-0103 DB request wrapper: open tx + `SET LOCAL app.tenant_id`; forbid tenant queries outside it (lint + runtime guard). — _evidence: `withTenant()` in `packages/db/src/client.ts` (`SET LOCAL app.tenant_id` + runtime guard outside the tx)._
- [x] T-0104 `rls-check` script: assert every `@tenant` table has RLS; red-team cross-tenant read returns 0 rows. Add to `pnpm verify`. — _evidence: `packages/db/src/rls/check.ts`; part of `pnpm verify`; passed 2026-12-11 (local PG16)._
- [ ] T-0105 ~~Auth.js + WorkOS SSO~~ **Auth.js v5 + Microsoft Entra ID SSO** (ADR-006, `0009-real-auth.md`); session persisted in `hub.session`, carries real `userId` resolved via `hub.membership`. See M6.5 section below for the task breakdown. **Status 2026-12-11:** NOT done — `getSession()` still returns demo owner `['*']`; groundwork only (spec/ADR, `hub_012`, pinned Auth.js, validated config).
- [ ] T-0106 Org switcher UI + `setActiveOrg`; resolves `tenant_id` for the request.  (FR-PLAT-02) — _no implementation found in repo 2026-12-11; tenant still comes from the URL slug (OQ-012/OQ-017)._
- [x] T-0107 Seed script: tenants Hotel / IT / Legal + users + roles.  (Acceptance §1) — _evidence: `packages/db/src/seed.ts`; `pnpm db:seed` → 3 tenants (grand-vista-hotel, novatech-msp, lex-partners-legal) with membership/Owner role; idempotent._

## M2 — Module registry & dynamic menu  (FR-PLAT-01/03, FR-NAV-*)  ✓ GATE D ea88b90

- [x] T-0201 `ModuleManifest` type + module loader in `packages/modules`. [98fbef7]
- [x] T-0202 `config/module.registry.json` + Zod schema. [98fbef7]
- [x] T-0203 `config/industry.templates.json` (industry → default active modules) + schema. [98fbef7]
- [x] T-0204 `config/nav.order.json` (stable global section order) + schema. [98fbef7]
- [x] T-0205 `config/rbac.json` permission catalog + `hasPermission()` in `@hub/core`. [98fbef7]
- [x] T-0206 `resolveNavigation(tenant, user)` + unit tests (permission filtering, ordering, per-tenant difference). [98fbef7]
- [x] T-0207 Sidebar UI rendering `resolveNavigation`; no static menu anywhere.  (FR-NAV-01) [98fbef7]
- [x] T-0208 Marketplace UI: activate/deactivate module → updates `organization.active_modules`; menu updates live.  (FR-NAV-03) [98fbef7]

## M3 — ITSM reference module  (FR-ITSM-01)  ✓ GATE M3 44ddc87 / c57e25a

- [x] T-0301 Tables `itsm_ticket`, `itsm_asset`, `itsm_comment` (+RLS via T-0102). [44ddc87]
- [x] T-0302 ITSM manifest: nav, permissions, entities. [44ddc87]
- [x] T-0303 `audit()` helper in `@hub/core`; write on every mutation in same tx.  (NFR-SEC-03) [44ddc87]
- [x] T-0304 Ticket list + filters (tRPC + RSC table). [44ddc87]
- [x] T-0305 Ticket detail + create/edit (Zod-validated procedures). [44ddc87]
- [x] T-0306 i18n ES/EN for all ITSM strings; a11y pass on ticket screens. [44ddc87]

## M4 — AI gateway + Copilot  (FR-AI-01/04)  ✓ GATE M4 878df58
- [x] T-0401 `@hub/ai` gateway: `complete/stream/embed/extract`, provider adapters (Anthropic). [878df58]
- [x] T-0402 `ai_cost_ledger` + cost tagging + per-tenant rate limit 100k tokens/day.  (NFR-COST-01) [878df58]
- [x] T-0403 `embedding` table + pgvector hnsw index; tenant-scoped retrieval; rls-check 18/18. [878df58]
- [x] T-0404 Copilot panel (streaming SSE) grounded on tenant tickets; GROUNDED indicator. [878df58]
- [x] T-0405 Copilot ITSM summarize: audit+cost in same tx, gated by ai.action.execute. (FR-ITSM-03) [878df58]

## M5 — Workflow engine + builder  (FR-AI-03)  ✓ GATE M5 (E2E prod 2026-07-06)
- [x] T-0501 Workflow DAG schema (`workflow.graph jsonb`) + Zod. [69446ad]
- [x] T-0502 Queue executor with per-step logging into `workflow_run` — pivoted BullMQ→Postgres queue + pg_cron, see ADR-001. [69446ad → 3bb567d]
- [x] T-0503 Node types: trigger, action, ai, branch, notify. [69446ad]
- [x] T-0504 Visual drag-drop builder editing the same JSON. [ed51c52]
- [x] T-0505 Ship reference workflow Email→OCR→Classify→Create Ticket→Assign→Respond→Notify.  (Acceptance §3) — E2E verified in production 2026-07-06: 3 consecutive runs succeeded (steps=8, one claim per tick, no double-claim), cost ledger + 5 audit entries per run, cross-tenant read = 0 rows, rls-check 22/22. [3bb567d + 9dbf89f]
- [x] T-0506 Hardening: HMAC-SHA256+timestamp auth on cron endpoint (anti-replay 30s, constant-time). [145023a]
- [x] T-0507 Hardening: queue retry with exponential backoff — attempts/max_attempts/next_retry_at, migration 008; verified in prod (BOM incident: 3 attempts then failed permanently, zero lost runs). [23022fd]
- [x] T-0508 Hardening: LLM timeout (30s) + circuit breaker (5 fails → open 60s) with typed errors. [84651f3]
- [x] T-0509 Hardening: `/api/health/cron` + `hub.cron_heartbeat` + one-line JSON runner logging. [214b4eb]
- [x] T-0510 Infra fixes: `prepare:false` for Supavisor tx pooling [a02fcfa]; BOM sanitization of ANTHROPIC_API_KEY in `@hub/ai` [9dbf89f].

## Security & ops hardening (pre-M6 gate)  — see ADR-001
- [x] T-0S01 Access gate middleware — protect app + tRPC in demo mode until SSO; `x-access-key`/cookie, cron/health excluded, fails closed. Verified in prod (anon→401, cron→200). [4be7325 + b878ef7]
- [x] T-0S02 Zombie-run reaper — requeue/fail runs stuck in `running` past visibility timeout; audited, unit-tested, verified in prod (3 paths). [ad8c098]

## M-IMP — Audit-driven improvement wave  (see 0006-improvements.md)
- [x] T-0901 Docs accuracy (FR-IMP-01): README + `0002-architecture` + `0004-plan` reflect shipped stack (Postgres queue/pg_cron, Vercel/Supabase, demo gate); superseded lines link ADR-001. [478731b]
- [x] T-0902 AGENTS.md rewrite (FR-IMP-02): project-specific operating manual — module map, shipped architecture, `hub`-schema rule, section state, SDD workflow. [c58dd37]
- [x] T-0903 RBAC catalog (FR-IMP-03/NFR-IMP-01): add missing ITSM permissions; add manifest↔rbac consistency test to `pnpm verify`. [9b30265]
- [x] T-0904 Menu integrity (FR-IMP-04): no seeded-tenant nav entry 404s — real page, "coming soon" scaffold, or gated out. [b25ddb6]
- [x] T-0905 Audit Log UI (FR-IMP-05): read-only tenant-scoped `/admin/audit` over `audit_log`. [b25ddb6]
- [x] T-0906 Live dashboard (FR-IMP-06): tickets/AI-spend/workflow/activity widgets from existing tables; per active module. [1c92964]
- [x] T-0907 Design direction (FR-IMP-07): ADR-003 (palette/type/layout/motion) applied to shell + dashboard + one module; tokens only, quality floor met. [5fa7088]

## M-HARD — Enterprise hardening wave  (see 0007-enterprise-hardening.md)
- [x] T-1001 Security headers (FR-HARD-01/NFR-HARD-01): global CSP + HSTS + X-Frame-Options + nosniff + Referrer-Policy + Permissions-Policy via `next.config` `headers()`; header-contract test in `pnpm verify`. [977a196]
- [x] T-1002 Resilience surfaces (FR-HARD-02/NFR-HARD-02): `global-error` + app `error` (recoverable, trace id, no stack) + dashboard/ITSM `loading` skeletons + branded `not-found`, in ADR-003 cockpit language. [01643fb]
- [x] T-1003 Auth seam (FR-HARD-03): single `getSession()` in `apps/web/src/lib/auth.ts`; tRPC context + tenant layout both consume it; documented T-0105 drop-in; no runtime change. [558d0d7]
- [x] T-1004 Observability (FR-HARD-04): structured JSON logger `apps/web/src/lib/log.ts` with `traceId`/`tenantId`; error boundaries + tRPC/API error paths log through it; user-visible id == log id. [be7dc08]

## M6 — Agent Builder + Document Intelligence  (FR-AI-02/05)  — see 0008-m6-agents-and-docs.md
### M6a — Agent Builder (APPROVED 2026-07-13)
- [x] T-0601 `ai_agent` + `ai_agent_run` tables (migration 009, @tenant RLS) + agent runtime with permission ceiling (caller ∩ agent); 9 unit tests. [7d13ceb]
- [x] T-0602 Agent Builder UI: identity/objective/model/system-prompt/permissions/tools/channels + agent tRPC router (CRUD/test/analytics), EN+ES i18n. [2420dca]
- [x] T-0603 Agent test panel + per-agent analytics (runs, success rate, cost, tokens) from `ai_agent_run`. [1cd783f]
### M6b — Document Intelligence (APPROVED 2026-07-14 — CTO mission, ADR-004; scope amended: +Office docx/xlsx via local parse)
- [x] T-0604 ADR-004 + `document`/`knowledge_source` tables (migration 011, @tenant RLS) + Storage bucket `hub-documents` (private, 32MB) + `embedding.chunk_index` for multi-chunk sources. [1ca1bf0]
- [x] T-0605 Extraction pipeline on the workflow_run queue (`doc.process` action): PDF/images via Claude native (`extractDocument` in `@hub/ai`), docx/xlsx via local parse (`mammoth`/`xlsx`), M5 breaker+timeout, `doc:extract:*`/`doc:index:*` cost tags + audits, chunk (1200/200) + Voyage indexing. [69f8458 + d4501e3]
- [x] T-0606 `document` tRPC router (signed-URL direct upload, `docs.view`/`docs.manage`) + `/documents` UI + `read_documents` agent tool (deny-by-default) [e511cf1 + 07d7cdb] — prod E2E verified 2026-07-15: all 4 file types (pdf/docx/xlsx/png) uploaded via signed URL → `indexed` (1 chunk + embedding + 3 audits + extract/index cost rows each); ALLOW run `e8301c40` cites MAINT-4242/SW-77/BUDGET-5591 (content only in the docs, retrieve chunks=5); DENY run `06d3fc36` retrieve chunks=3 (tickets only, docs excluded at SQL level), answer contains no document content. `KnowledgeSource` connector interface: `pdf` (upload) concrete, rest declared/stubbed (M7 T-0705).
- [x] T-0606a Corregir `/documents` (500 «No QueryClient set» + sin comprobación de `docs.view`). — spec `0014-documents-page-fix.md` APPROVED y plan `docs/plans/T-0606a-documents-fix-plan.md` APROBADO (OQ-034 A, 2026-12-12). Origen: OQ-033 A. **Hecha [7695d7b]:** tareas 1–5 con evidencia en `docs/qa/T-0606a-documents.md`; en producción desde `main` @ `37b1ebb` (`dpl_BXzM1s82Vt7FmYW7VcUKY7aCsCUY`): `/app/novatech-msp/documents` responde 200 con el título en EN y ES y el panel de subida (verificado 2026-12-13, `docs/journal/overnight-2026-12-13.md`).

### M6b — post-close findings
- [x] T-0607 **Embed cost lost when retrieval fails after a billable embed** — formal disposition (CTO request, T-0105 mission §1).
  **Root cause:** not a transaction problem — the embed cost is correctly written in the same tx as the run row (064e0c8 guarantee) *when `resolveGrounding` returns a usage*. The gap was upstream: the degradation contract's single try/catch conflated "embed failed" (nothing billable) with "retrieve failed AFTER a successful, billable Voyage call", collapsing `embedUsage` to `null` before any tx began — so both run-tx paths (success and LLM-failure) had nothing to ledger. The 064c0e8 guarantee never covered it because it operates on the value `resolveGrounding` returns.
  **Reproducibility:** 2 confirmed prod occurrences on 2026-07-15 (runs `2d54e3e3`, `5c8749d4` — real Voyage embeds, 0 `agent:*:embed` ledger rows in the run tx), deterministic under the 07d7cdb array-param bug. Post-07d7cdb it is non-deterministic but real: any transient retrieval failure (pooler timeout, DB blip) after a successful embed reproduces it.
  **Severity: LOW (S3)** — cost under-reporting of query-time embeds (~$2e-7/occurrence) + marginal weakening of the daily token rate limit. No security or tenant-isolation impact; fails in the platform's favor billing-wise but against observability.
  **Disposition: fixed (trivial, self-contained)** — `resolveGrounding` now has separate failure domains: retrieve failure preserves `emb.usage` (both run-tx paths already ledger it) and records a distinct step `skipped: 'retrieval failed'` instead of mislabeling it as provider unavailability. Contract test updated to pin the billable-usage survival.

## M6.5 — Real Authentication (T-0105, ADR-006)  — see 0009-real-auth.md
- [x] T-1051 Fase A: repo audit (auth code, `demo-user` sites, spec conflicts) + confirmed prod exposure probe. Reported to CTO before any architecture decision. _Evidence: "Confirmed exposure" section of `specs/0009-real-auth.md` [1927d32]._
- [x] T-1052 Fase B: spec 0009 + ADR-006 (Auth.js v5 + Entra ID on existing `hub.user`/`membership`/`role`) + migration 012 (`hub.session`, `hub.account`, `user.provider`/`provider_account_id`) + Entra ID app registration instructions. [1927d32 + 5f0c281] _(migration versioned as `supabase/migrations/hub_012_real_auth.sql`; PG17 verified, PG16 pending per plan; `hub_022` revokes `authenticated` on session/account, applied live 2026-12-07.)_
- [ ] T-1053 Fase C: Auth.js login flow (Entra ID OIDC) + `getSession()` rewritten to resolve real permissions via `hub.membership`, deny-by-default; every `actorId`/`created_by` write repointed from `demo-user`; cross-tenant rejection test (closes the Fase A exposure).
  **Progress 2026-12-11 (plan `docs/plans/T-1053-auth-plan.md` §4): tasks 1–7 implemented behind `AUTH_MODE` (default `demo`)** — 1 `hub_012` [5f0c281], 2 pinned `next-auth@5.0.0-beta.32` [ea9977d], 3 Zod config [c0c94d8, 260568f], hashed session tokens + `iss`/`tid` validation [80c1de1], 5–6 async `getSession()` + cross-tenant rejection [f4ac07d], 4 Auth.js route/adapter/login + 7 actor ids (see git log). OQ-018/OQ-019 resolved (A). **Task 8 done** (ADR-006 amendments A1–A6, `0003-data-model.md`). **Tenant picker done** (ADR-006 A7). **Sign-out + tenant switch done** (A8). **Pending:** end-to-end OIDC against a real Entra app (needs the owner's credentials); OQ-020 resolved (A: `AUTH_ALLOWED_ENTRA_TENANTS` allowlist, implemented); CTO security review. **Box stays open** until real Entra login is verified and the cutover (T-1054) is approved. **2026-12-13:** real Entra OIDC round trip verified on a Vercel preview (`AUTH_MODE=entra`): invited user signed in, invitation accepted and landed on the tenant dashboard; a user without the `email` claim was rejected with the new `MissingEmail` message (OQ-040, PR #7 [37b1ebb]). Evidence: `docs/journal/overnight-2026-12-13.md`. Cutover (T-1054) still pending CTO approval, so the box stays open.
- [ ] T-1054 Fase D: cutover plan + rollback plan presented — **executed only after explicit CTO confirmation**.
  **Progress 2026-12-15:** cutover ejecutado en producción por orden expresa del propietario (`AUTH_MODE=entra`, `dpl_EwqQAKEXo2RkVeKC9ycqaxsY26qL`); login real con Microsoft verificado por el propietario hasta el tenant `grand-vista-hotel`. **Pending:** revisión de seguridad del CTO (P1), checklist restante (otros tenants, cierre de sesión, tenant ajeno, `unknown_user`, logs) y observación sobre el menú de ITSM en el hotel. **Box stays open.** Evidencia: `docs/qa/T-1054-cutover.md`.
  **Progress 2026-12-13:** plan de cutover y rollback redactado (**Proposed**) en `docs/runbooks/cutover-entra.md`; decisión abierta sobre `ACCESS_KEY` en OQ-039. **Pending:** presentación al CTO, confirmación expresa y ejecución.
- [ ] T-1055 Fase E: RUNBOOK (add tenant/IdP, diagnose broken login, emergency rollback) + `pnpm verify` green with `hub.session`/`hub.account` in rls-check (documented non-`@tenant`).
  **Progress 2026-12-13:** sección «Real login operations» añadida a `RUNBOOK.md` (**Proposed**; sin ejecutar contra producción; alta de tenant: **Unknown**). `pnpm verify` completo con `rls-check` (incluye `hub.session`/`hub.account` como no `@tenant`) **Verified** 2026-12-13 en PG16 desechable (`docs/qa/verify-2026-12-13.md`). **Pending:** PG17/CI y revisión del CTO; la casilla sigue abierta hasta ejecutar y revisar el cutover.
- [ ] T-1056 Retirar el access gate (`ACCESS_KEY`) tras un periodo de login estable (OQ-039 A). **Requiere spec y plan propios aprobados antes de implementar**: excluir `/login` y `/api/auth/*`, no fallar cerrado con `AUTH_MODE=entra`, conservar `/api/cron/*` y `/api/health/*`, tests de middleware y plan de rollback. Depende de T-1054 ejecutada. **Pending** — sin spec.

## M-CRM — CRM module  (spec `0010-crm.md`, APPROVED 2026-12-05)
- [x] T-1101 Schema, migration, RLS and cross-tenant tests (NFR-CRM-01). [7386b70, 38bae99, 63a94d6] — `hub_020_crm_schema.sql` applied to the shared project 2026-12-06 (owner-authorized).
- [x] T-1102 Repositories, Zod schemas, tRPC router with `permissionProcedure`, audit. [e6e233e, 74d1abf]
- [x] T-1103 Account/contact/deal screens + ES/EN i18n. [e3817a0, e4d7693, 39297e4]
- [x] T-1104 Deal stage change on detail page (FR-CRM-07). [d3bb008]
- [x] T-1105 Demo seed, E2E and real routes replacing the CRM ComingSoon. [2206bac, 3cdcbbe, 618647c]
  _Verified locally (2026-12-11 `pnpm verify` green, 3 cross-tenant integration files pass; E2E 40/40 on local PG17 per MEMORY). Pending: PG17 re-run of `rls-check`, manual browser check against the shared DB, CI. Backend follow-ups (a)–(d) of spec 0010 §8 and NFR-CRM-07 indexes/`pg_trgm` remain open._

## M7 — Admin / settings / billing / integrations
- [ ] T-0701 Users & Roles & Permissions admin UI (RBAC editor). — _read-only page shipped [30fa0bf]; editing pending._ **2026-12-11: spec `0011-user-invitations.md` APPROVED (OQ-021..OQ-025 resueltas); plan `docs/plans/T-0701-invitations-plan.md` APROBADO por el propietario. Tareas 1 (`hub_023_invitation.sql`, aplicada al Supabase compartido el 2026-12-12) 2 (planificador puro `packages/db/src/invitations/plan.ts`) 3 (repositorio `packages/db/src/queries/invitations.ts`) y 4 (aceptación en el login; **pendiente de revisión de seguridad del CTO**) 5 (router tRPC `members`, `apps/web/src/server/routers/members.ts`) 6 (UI para invitar, listar y revocar en `admin/users`) y 7 (cambiar rol, suspender y reactivar, con confirmación) hechas. 8 (i18n y a11y: axe, teclado, 390 px) hecha. 9 (E2E Playwright con sesiones reales: permisos, suspender/reactivar, cambio de rol) hecha. 10 (documentación, ADR-007) hecha. T-0701a implementada en local; `hub_023` aplicada al Supabase compartido el 2026-12-12; revisión del CTO y despliegue pendientes.** **T-0701b (editor de roles): spec `0012-role-editor.md` APPROVED, plan `docs/plans/T-0701b-roles-plan.md` APROBADO; tareas 1 (planificador puro `packages/db/src/roles/plan.ts`) 2 (repositorio `queries/roles.ts`) 3 (bloqueo del rol al asignarlo) 4 (test cross-tenant de `role`) 5 (router tRPC `roles`) y 6 (UI para listar, crear y editar roles en `admin/users`) hechas, 7 (borrado con confirmación y motivo `role_in_use`) hecha, 8 (i18n, a11y y E2E con sesiones reales) y 9 (documentación, ADR-008) hechas. T-0701b implementada y verificada en local; revisión del CTO pendiente.**
- [ ] T-0702 Company / branding / security settings. — _read-only org profile page shipped [30fa0bf]._ **T-0702a (nombre + política de invitaciones) hecha en local 2026-12-12: spec `0015` APPROVED, plan aprobado, tareas 1–8, ADR-009, `docs/qa/T-0702a-settings.md`; `hub_024` aplicada al Supabase compartido el 2026-12-12 (despliegue pendiente). Branding y seguridad: tareas futuras con su propia spec (T-0702 queda abierta).**
- [ ] T-0703 API keys (hashed, scoped) + external REST `/api/v1` + OpenAPI.
- [ ] T-0704 Billing (Stripe) + plan → module entitlements.
- [ ] T-0705 Connectors: SharePoint, Confluence, Notion, Drive, OneDrive via `KnowledgeSource`.

## M8 — Responsive / a11y / i18n / hardening
- [ ] T-0801 Tablet slide-over Copilot; mobile bottom-bar + drawer nav.  (NFR-A11Y-01) — _partial: responsive nav (`MobileNav`, Escape to close) [980bda9, bd6ea35]; tablet slide-over Copilot not verified._
- [ ] T-0802 WCAG 2.2 AA audit + fixes. — _partial: shell + foco de scroll en tablas corregidos [08e57d0]; **T-0802a** (contraste de las pantallas restantes): spec `0013-a11y-remaining-screens.md` APPROVED y plan `docs/plans/T-0802a-a11y-plan.md` APROBADO (OQ-032 B, OQ-033 A, 2026-12-12); tareas 1–6 hechas y verificadas en local (`docs/qa/T-0802a-contrast.md`). `/documents` 500 irá en tarea aparte; T-0802 sigue abierta (auditoría manual WCAG 2.2, lector de pantalla)._
- [ ] T-0803 Complete ES/EN localization sweep.  (NFR-I18N-01) — _partial: `platform` namespace (shell, dashboard, users, assets, settings, audit, coming-soon) + CRM, with parity test [980bda9]; full sweep not verified._
- [ ] T-0804 Load test → NFR-PERF-01 / NFR-SCALE-01; fix hotspots.
- [ ] T-0805 Observability: OTel traces (tenantId+traceId), per-tenant cost dashboard.
- [ ] T-0806 Run full v1 acceptance suite (spec §6); all green.
