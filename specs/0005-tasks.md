# 0005 — Tasks

**Status:** APPROVED · **Owner:** CTO · **Last updated:** 2026-09-23

> Atomic, checkable. Take the top unchecked task **in the current milestone**. Reference the requirement ID it satisfies. Check off with the commit SHA. Run `pnpm verify` before checking off.

## M0 — Foundations
- [ ] T-0001 Init pnpm monorepo (`apps/web`, `packages/*`) with TS strict base config.
- [ ] T-0002 ESLint + Prettier + import-boundary rule (a module package may not import another module's internals).
- [ ] T-0003 Vitest + example test; `pnpm verify` = `typecheck && lint && test`.
- [ ] T-0004 Provision Supabase project (Postgres 16 + `vector` extension); wire `DATABASE_URL` / pooled URL; `supabase link`.
- [ ] T-0005 Drizzle setup + first migration runner; `pnpm db:migrate`.
- [ ] T-0006 `@hub/core` config loader: load `config/*.json`, validate with Zod, fail boot on invalid. (NFR: config validated)
- [ ] T-0007 GitHub Actions CI running `pnpm verify` on PR.

## M1 — Tenancy & auth  (NFR-SEC-01/02)
- [ ] T-0101 Tables: `organization`, `user`, `membership`, `role` (Drizzle).
- [ ] T-0102 RLS helper: generate `ENABLE/FORCE RLS` + `tenant_isolation` policy for every `@tenant` table.
- [ ] T-0103 DB request wrapper: open tx + `SET LOCAL app.tenant_id`; forbid tenant queries outside it (lint + runtime guard).
- [ ] T-0104 `rls-check` script: assert every `@tenant` table has RLS; red-team cross-tenant read returns 0 rows. Add to `pnpm verify`.
- [ ] T-0105 ~~Auth.js + WorkOS SSO~~ **Auth.js v5 + Microsoft Entra ID SSO** (ADR-006, `0009-real-auth.md`); session persisted in `hub.session`, carries real `userId` resolved via `hub.membership`. See M6.5 section below for the task breakdown.
- [ ] T-0106 Org switcher UI + `setActiveOrg`; resolves `tenant_id` for the request.  (FR-PLAT-02)
- [ ] T-0107 Seed script: tenants Hotel / IT / Legal + users + roles.  (Acceptance §1)

## M2 — Module registry & dynamic menu  (FR-PLAT-01/03, FR-NAV-*)  ✓ GATE D ea88b90

- [x] T-0201 `ModuleManifest` type + module loader in `packages/modules`. [98fbef7]
- [x] T-0202 `config/module.registry.json` + Zod schema. [98fbef7]
- [x] T-0203 `config/industry.templates.json` (industry → default active modules) + schema. [98fbef7]
- [x] T-0204 `config/nav.order.json` (stable global section order) + schema. [98fbef7]
- [x] T-0205 `config/rbac.json` permission catalog + `hasPermission()` in `@hub/core`. [98fbef7]
- [x] T-0206 `resolveNavigation(tenant, user)` + unit tests (permission filtering, ordering, per-tenant difference). [98fbef7]
- [x] T-0207 Sidebar UI rendering `resolveNavigation`; no static menu anywhere.  (FR-NAV-01) [98fbef7]
- [x] T-0208 Marketplace UI: activate/deactivate module → updates `organization.active_modules`; menu updates live.  (FR-NAV-03) [98fbef7]
- [x] T-0209 General-industry fallback template: any unlisted trade can onboard onto the same codebase and then adjust modules in Marketplace; onboarding template labels are localized EN/ES/DE. (FR-PLAT-01) [5175720]

## M3 — ITSM reference module  (FR-ITSM-01)  ✓ GATE M3 44ddc87 / c57e25a

- [x] T-0301 Tables `itsm_ticket`, `itsm_asset`, `itsm_comment` (+RLS via T-0102). [44ddc87]
- [x] T-0302 ITSM manifest: nav, permissions, entities. [44ddc87]
- [x] T-0303 `audit()` helper in `@hub/core`; write on every mutation in same tx.  (NFR-SEC-03) [44ddc87]
- [x] T-0304 Ticket list + filters (tRPC + RSC table). [44ddc87]
- [x] T-0305 Ticket detail + create/edit (Zod-validated procedures). [44ddc87]
- [x] T-0306 i18n ES/EN for all ITSM strings; a11y pass on ticket screens. [44ddc87]

### M3.1 — ITSM reference completion  (spec 0012)

- [x] T-0310 Expose validated SLA/source/client/assignee/asset fields in ticket create/edit flows. [551271e]
- [x] T-0311 Replace the Assets scaffold with tenant-scoped, audited list/create/update functionality under `itsm.asset.manage`. [551271e]
- [x] T-0312 Enqueue one idempotent workflow run per overdue unresolved ticket and post the escalation comment through the existing workflow engine. [551271e]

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

### M6b — post-close findings
- [x] T-0607 **Embed cost lost when retrieval fails after a billable embed** — formal disposition (CTO request, T-0105 mission §1).
  **Root cause:** not a transaction problem — the embed cost is correctly written in the same tx as the run row (064e0c8 guarantee) *when `resolveGrounding` returns a usage*. The gap was upstream: the degradation contract's single try/catch conflated "embed failed" (nothing billable) with "retrieve failed AFTER a successful, billable Voyage call", collapsing `embedUsage` to `null` before any tx began — so both run-tx paths (success and LLM-failure) had nothing to ledger. The 064c0e8 guarantee never covered it because it operates on the value `resolveGrounding` returns.
  **Reproducibility:** 2 confirmed prod occurrences on 2026-07-15 (runs `2d54e3e3`, `5c8749d4` — real Voyage embeds, 0 `agent:*:embed` ledger rows in the run tx), deterministic under the 07d7cdb array-param bug. Post-07d7cdb it is non-deterministic but real: any transient retrieval failure (pooler timeout, DB blip) after a successful embed reproduces it.
  **Severity: LOW (S3)** — cost under-reporting of query-time embeds (~$2e-7/occurrence) + marginal weakening of the daily token rate limit. No security or tenant-isolation impact; fails in the platform's favor billing-wise but against observability.
  **Disposition: fixed (trivial, self-contained)** — `resolveGrounding` now has separate failure domains: retrieve failure preserves `emb.usage` (both run-tx paths already ledger it) and records a distinct step `skipped: 'retrieval failed'` instead of mislabeling it as provider unavailability. Contract test updated to pin the billable-usage survival.

## M6.5 — Real Authentication — superseded implementation path (ADR-007)

ADR-006 / Auth.js + Entra ID was an earlier enterprise-only direction and is superseded where it
conflicts with ADR-007. Enterprise SSO remains additive; it is not the customer login baseline.

- [x] T-1061 Link verified Supabase Auth identity to `hub.user.auth_user_id`; preserve `hub.membership` + `hub.role` as authorization source of truth. [816e484]
- [x] T-1062 Replace demo access gate with server-verified Supabase Auth session seam and deny-by-default tenant authorization. [bd78935 + 1029317]
- [x] T-1063 Ship email/password signup, sign-in/out, verification, recovery/reset and self-serve onboarding with secure HttpOnly cookies. [bd7c33c + 0647f8f + 4cbf6c3]
- [x] T-1064 Add cross-tenant/auth-context security tests, verified-email enforcement, exact membership selection and same-origin auth mutation guard. [69fa5e2 + cf17265 + 186f9a4]
- [x] T-1065 Persist EN/ES/DE locale through auth/onboarding and expose runtime language switching. [2cae9c0 + ffaa317 + 21b2c22 + 8338811]

**Launch external configuration:** Supabase Auth leaked-password protection must be enabled before a
public production launch (ADR-007). This is not a code workaround item.

## M7 — Admin / settings / billing / integrations
- [x] T-0701 Users & Roles & Permissions admin UI (RBAC editor). [b2f0bec + 643c9c7]
- [x] T-0702 Company / branding / security settings. [d977c19 + 17d41f9]
- [x] T-0703 API keys (hashed, scoped) + external REST `/api/v1` + OpenAPI; tenant bootstrap isolated behind a locked SECURITY DEFINER boundary. [7efd8c7 + 229536d + 855408c]
- [ ] T-0704 Billing (Stripe) + plan → module entitlements. Partial: fail-closed signed webhook boundary shipped [98fdbcb]; checkout/subscription mutation and plan entitlements remain `BLOCKED_EXTERNAL` until real Stripe credentials, price IDs and an approved plan→tier contract exist.
- [ ] T-0705 Connectors: SharePoint, Confluence, Notion, Drive, OneDrive via `KnowledgeSource`. Partial: truthful connection-state surface shipped [08afe92 + 9d5efe1]; live OAuth/connect/sync remains `BLOCKED_EXTERNAL` pending provider app credentials.

## M8 — Responsive / a11y / i18n / hardening
- [x] T-0801 Responsive mobile header/menu and permission-derived bottom shortcuts.  (NFR-A11Y-01) [4d2340c + b8bd99c]
- [ ] T-0802 WCAG 2.2 AA audit + fixes. Partial: global focus-visible/reduced-motion support, semantic form/table labels, localized error states and keyboard-safe responsive navigation are shipped; authenticated axe/manual audit remains.
- [x] T-0803 Complete ES/EN/DE localization sweep across production-complete flows and application chrome; persist locale and render the correct document language.  (NFR-I18N-01) [8338811 + 700b4da + 17d41f9 + 643c9c7 + b8bd99c]
- [ ] T-0804 Load test → NFR-PERF-01 / NFR-SCALE-01; fix hotspots. Harness with real dashboard/search thresholds shipped [e357d36]; all hub RLS init-plan findings removed [3a52d36]. Authenticated production measurement remains pending a verified test account + approved load window.
- [ ] T-0805 Observability: OTel traces (tenantId+traceId), per-tenant cost dashboard. Partial: per-tenant 30-day AI cost/model dashboard [dbb7009], W3C trace-context propagation [13db923]. OTLP/OpenTelemetry exporter configuration remains pending.
- [ ] T-0806 Run full v1 acceptance suite (spec §6); all green.
- [x] T-0807 Database reproducibility + migration-history integrity: verified production-catalog bootstrap, exact 013–019 Supabase filenames, fail-closed root migration path and CI drift gate. (spec 0023) [22fb372 + f1b3d31 + 463d0dc + 17ba9ea + a0649e3]
