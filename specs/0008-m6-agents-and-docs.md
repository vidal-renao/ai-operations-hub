# 0008 — M6: Agent Builder & Document Intelligence

**Status:** M6a SHIPPED (Agent Builder) · M6b APPROVED (Document Intelligence — CTO mission 2026-07-14, ADR-004 accepted) · **Owner:** CTO / Principal engineer · **Last updated:** 2026-07-14

> **CTO decision 2026-07-13:** proceed with **M6a only** (Agent Builder, T-0601/02/03). M6b (Document
> Intelligence, T-0604/06) is deferred as a separate decision; do not start it in this batch.
> **CTO decision 2026-07-14 (supersedes the deferral):** M6b proceeds with ADR-004 accepted and an
> **amended scope**: v1 covers **PDF + images + Office (docx/xlsx)** — Office via local pure-JS
> parsing (`mammoth`, `xlsx`), never sending binaries to the LLM. The "Office out of scope" line
> below is superseded. Storage/extraction/no-Files-API decisions are recorded in ADR-004.
> Migration numbering note: 010 was taken by the Voyage dimension change (ADR-005), so M6b tables
> ship as migration **011**.
**Requirements:** FR-AI-02 (Agent Builder), FR-AI-05 (Document Intelligence), FR-AI-04 (cost ledger, already shipped)
**Tasks:** T-0601..T-0606 (see `0005-tasks.md`)

> This is the contract for M6. It is written **after** a repo-grounded readiness review (Current Truth
> below), not from memory. M6 is split into two shippable phases — **M6a Agent Builder** (no external
> dependency) and **M6b Document Intelligence** (needs a storage + OCR decision, resolved here). Each
> phase is independently mergeable and gated by `pnpm verify`.

---

## Current Truth (verified 2026-07-13, HEAD `77dbb15`)

**Already in place (reused, not rebuilt):**
- **Data model** for all three entities is already specified in `0003-data-model.md` (`ai_agent`,
  `knowledge_source`, `document`, `embedding`). Field lists are authoritative there.
- **RBAC** already catalogs `ai.agents.manage`, `ai.copilot.use`, `ai.action.execute`, `docs.view`,
  `docs.manage` (`config/rbac.json`); Admin role has `ai.*`+`docs.*`, Agent role has
  `ai.copilot.use`+`ai.action.execute`.
- **Manifests** exist: `ai-agents` (nav `/ai/agents` gated `ai.agents.manage`), `documents` (nav
  `/documents` gated `docs.view`). Both currently resolve to the "coming soon" scaffold (no dead end).
- **AI gateway** `@hub/ai` already exposes `complete` / `stream` / `embed` / `extract(schema)` —
  extraction (FR-AI-05's core) and RAG embeddings already work; every call is cost-tagged + audited.
- **Patterns to mirror:** `workflow.ts` router is the exact CRUD template (permissionProcedure →
  resolveTenantId → withTenant → audit → Zod); `packages/db/src/{schema,queries}/workflow.ts` is the
  schema+repo template; `trpc.ts` `permissionProcedure` enforces RBAC; RLS applied via numbered SQL
  migration + registered in `rls/check.ts` `TENANT_TABLES` + `rls/apply.ts`.
- **DB:** shared Supabase `focgfmhgfmhmcbywwsej`, schema `hub` only (project also hosts unrelated apps —
  a `phase2_agent_builder` migration there belongs to the WhatsApp SaaS in another schema, NOT us).
  Next migration number = **009**. No `ai_agent`/`document`/`knowledge_source` tables exist yet.

**Missing (the M6 build):** the three tables + RLS, their DB queries, an `agent` tRPC router, the
`/ai/agents` UI (list + builder + test panel), the **agent runtime** (execute an agent with tools +
tenant-scoped RAG, honoring the agent's own permission ceiling), document **storage** + **OCR/parse +
classify + extract** pipeline, and the `KnowledgeSource` ingestion interface.

**Dependency verdict (explicitly checked):** M6 does **not** depend on any open short item.
- *ITSM Assets* — not needed; agent tools call existing capabilities (e.g. `itsm.create_ticket`, which
  already exists as a workflow handler).
- */admin/users (M7 RBAC editor)* — not needed; `ai_agent.permissions text[]` references the existing
  RBAC catalog; defining an agent's ceiling needs no user-management UI.
- *M8 a11y/i18n* — not a blocker; the i18n layer exists and new UI follows the ADR-003 quality floor +
  the i18n DoD. Full WCAG 2.2 / i18n sweeps remain separate milestones.

---

## Scope

### M6a — Agent Builder (T-0601, T-0602, T-0603)
- **`hub.ai_agent`** table (`@tenant`, RLS) + Drizzle schema + repo queries + migration 009.
- **`hub.ai_agent_run`** table (`@tenant`, RLS) — one row per test/execution: input, output, status,
  tokens, cost, trace_id, steps jsonb. Powers the analytics + test history.
- **`agent` tRPC router** — `list`, `get`, `create`, `update`, `archive` (gated `ai.agents.manage`);
  `test`/`run` (gated `ai.action.execute`). Zod in/out, audited, tenant-scoped.
- **Agent runtime** (`@hub/ai` or `apps/web/src/lib/agent/`) — executes an agent: system prompt +
  objective + tenant-scoped RAG retrieval (existing `embedding` table) + optional tools, via the
  `@hub/ai` gateway. **Security ceiling:** a tool call is refused unless BOTH the caller and the
  agent's `permissions` allow it (defense in depth). Every run cost-tagged (`agent:<id>`) + audited.
- **Agent Builder UI** at `/ai/agents` — list + create/edit form with the FR-AI-02 fields
  (identity/specialty/objective, model, system prompt, tools, knowledge sources, permissions,
  channels) and a **test panel** (send input → see grounded response, tokens, cost, steps).
- **Analytics** — per-agent runs / success rate / spend, read from `ai_agent_run` + `ai_cost_ledger`
  (which already carries `agent_id`).

### M6b — Document Intelligence (T-0604, T-0605, T-0606)
- **`hub.knowledge_source`** + **`hub.document`** tables (`@tenant`, RLS) + schema + queries + migration 010.
- **Storage:** **Supabase Storage** private bucket `hub-documents`, object path `${tenantId}/${documentId}/…`
  (tenant isolation by path prefix + RLS on the `document` row; signed URLs only). *(Supersedes the
  original "upload → S3"; ADR-001 already retired AWS/S3. Recorded as ADR-004.)*
- **Ingestion → OCR → classify → extract pipeline:** upload → store → for images/PDF use the
  **Anthropic vision model via `@hub/ai`** to OCR + classify `doc_type` + `extract(schema)` structured
  fields (no separate OCR service — consistent with "AI only via @hub/ai"); results written to
  `document.extracted jsonb` + `doc_type`. Runs through the existing **workflow_run queue** (async),
  not inline in the request.
- **`KnowledgeSource` interface** with **PDF** and **web** implementations concrete; other source types
  (sharepoint/confluence/notion/gdrive/onedrive/faq/db) declared but stubbed (each its own later task).
- **Documents UI** at `/documents` — list + upload + per-document extracted-fields view.

---

## Out of scope (M6)
- **External agent channels** (WhatsApp, email inbound, Slack). The `channels jsonb` field ships and the
  **web/in-app channel** (test panel) works; wiring real external channels is post-M6 (WhatsApp is a
  separate product entirely).
- **Office formats** (Word/Excel) OCR/parse — M6b covers **PDF + images** only; docx/xlsx parsing is a
  follow-up (needs parser libs). The `mime`/`doc_type` columns already allow for them.
- **Non-PDF/web knowledge connectors** — interface + stubs only (M7 T-0705 makes them real).
- **Visual DAG editor** for workflows (FR-AI-03) — that's the workflow builder, not M6.
- **M7 admin** (users/roles editor, billing) and **M8** (a11y/i18n/load-test sweeps).

---

## Architecture affected
- `packages/db` — 4 new tables (`ai_agent`, `ai_agent_run` [M6a]; `knowledge_source`, `document` [M6b]),
  schema + queries + RLS registry (`check.ts`, `apply.ts`) + migrations 009/010.
- `packages/ai` — agent runtime + (M6b) document pipeline helpers; still the single AI egress.
- `apps/web/src/server/routers` — new `agent` router (+ `document` router in M6b) wired into `_app.ts`.
- `apps/web/src/app/app/[tenantSlug]/ai/agents/**` and `…/documents/**` — real pages replacing the
  coming-soon scaffolds; the catch-alls remain for still-unbuilt sub-routes.
- **No change** to the runner/cron contract (ADR-001) beyond enqueuing document-processing runs on the
  existing `workflow_run` queue; the `workflow-runner` job is untouched.
- Supabase Storage bucket (M6b) — new, namespaced `hub-documents` to avoid collision in the shared project.

## Data model (new — fields authoritative in 0003)
- **`ai_agent`** `@tenant`: `id, tenant_id, name, specialty, objective, model, system_prompt,
  tools jsonb, knowledge_source_ids uuid[], permissions text[], channels jsonb, status, created_at, updated_at`.
- **`ai_agent_run`** `@tenant`: `id, tenant_id, agent_id, input text, output text, status, steps jsonb,
  prompt_tokens, completion_tokens, cost_usd, trace_id, created_at`.
- **`knowledge_source`** `@tenant`: `id, tenant_id, type, config jsonb, sync_status, created_at`.
- **`document`** `@tenant`: `id, tenant_id, source_id, filename, mime, storage_key, doc_type,
  extracted jsonb, status, created_at`.

## APIs & contracts (tRPC, Zod in/out, all `TenantInput`-scoped)
- `agent.list/get` — `ai.agents.manage`. `agent.create/update/archive` — `ai.agents.manage`.
  `agent.test` — `ai.action.execute` (runs the agent synchronously in the test panel, bounded tokens).
  `agent.listRuns` — `ai.agents.manage`.
- `document.list/get` — `docs.view`. `document.createUploadUrl` (signed) + `document.confirmUpload` —
  `docs.manage`. Processing is enqueued as a `workflow_run`; status polled via `document.get`.
- Every mutation writes `audit_log` in the same tx. Every AI call carries `tenantId`/`agentId`/`costTag`.

## Security & permissions
- All new tables `@tenant` with `ENABLE + FORCE RLS` + `tenant_isolation` policy; added to
  `rls/check.ts` `TENANT_TABLES` with a cross-tenant red-team assertion (0 rows). rls-check must stay green.
- **Agent action ceiling:** the runtime intersects caller permissions ∩ `agent.permissions`; a tool the
  agent isn't granted is refused even if the caller could do it. Prompt-injection cannot escalate.
- RAG retrieval is **tenant-scoped only** (existing `embedding` filtered by `tenant_id` under RLS).
- Storage objects are private; access via short-lived signed URLs; path prefixed by `tenant_id`.
- No secrets in code; document bytes never logged; agent I/O logged as ids/tokens/cost only.

## Migrations
- **009_agent_tables** (M6a): `ai_agent`, `ai_agent_run` + RLS policies + indexes (`tenant_id`, `agent_id`).
- **010_document_tables** (M6b): `knowledge_source`, `document` + RLS + indexes; Supabase Storage bucket
  `hub-documents` (private) created out-of-band and documented in RUNBOOK.
- Applied via Supabase MCP `apply_migration` (naming `009_…`, `010_…`), mirrored conceptually in `rls/apply.ts`.

## Tests
- Unit: agent runtime permission-ceiling (grant/deny matrix), RAG scoping, cost tagging; document
  classify/extract mapping; `KnowledgeSource` PDF + web parsers.
- Contract: `agent`/`document` routers reject missing permission (FORBIDDEN) and cross-tenant ids (NOT_FOUND).
- RLS: red-team cross-tenant read on all 4 new tables → 0 rows (in `rls-check`).
- Manifest↔RBAC consistency test already covers the nav permissions (green).
- Target: `pnpm verify` (typecheck + lint + vitest + rls-check) green; new tests added per task.

## Risks
1. **Prompt-injection → tool abuse** (High): mitigated by the caller∩agent permission ceiling + audit;
   tools are an allowlist, never free-form shell/db.
2. **Cost blow-up** from agent loops (Med): bounded max tokens/steps per run; every call in `ai_cost_ledger`;
   test panel capped.
3. **Shared-project storage collision** (Med): bucket namespaced `hub-documents`, path prefixed by tenant;
   never touch other apps' buckets/schemas.
4. **OCR accuracy on poor scans** (Med): vision model best-effort; `document.status` records
   `needs_review`; extraction is advisory, not authoritative.
5. **Long-running processing on serverless** (Low): offloaded to the existing async `workflow_run` queue,
   so no request-time limit; reaper already handles stuck runs.
6. **Scope creep into channels/office formats** (Med): explicitly out of scope above.

## Definition of Done (per task, per CLAUDE.md)
- Types strict (no `any`/`@ts-ignore` without `// SAFETY:`); `pnpm verify` green.
- New `@tenant` tables ship RLS policy **and** a failing-cross-tenant test.
- New procedures have Zod input/output; every mutation audited.
- User-facing strings via i18n (ES+EN).
- Task in `0005-tasks.md` checked off with commit SHA; architecture decisions as ADRs (ADR-004 storage).
- Verified in production (with access key): `/ai/agents` builds+tests an agent; `/documents` ingests a
  PDF and shows extracted fields; menu integrity preserved; rls-check 22→26 tables green.

## Recommended execution order
1. **M6a-1** T-0601 tables + runtime (migration 009, RLS, runtime + ceiling, tests).
2. **M6a-2** T-0602 Builder UI (`/ai/agents` list + form) on the runtime.
3. **M6a-3** T-0603 test panel + analytics. → *ship & verify M6a in prod.*
4. **M6b-1** ADR-004 (Supabase Storage) + T-0604 tables + bucket + upload flow (migration 010).
5. **M6b-2** T-0605 OCR→classify→extract pipeline on the queue.
6. **M6b-3** T-0606 `KnowledgeSource` PDF + web. → *ship & verify M6b in prod.*

## Gate verdict
- **M6a Agent Builder — READY.** Zero external dependencies; all patterns and RBAC exist; self-contained.
- **M6b Document Intelligence — READY WITH CONDITIONS:** (a) storage = Supabase Storage (ADR-004, decided
  here), (b) OCR = Anthropic vision via `@hub/ai` (decided), (c) scope = PDF+images + PDF/web connectors,
  office formats & external channels deferred. With those locked, no blocker remains.
- **Overall: READY WITH CONDITIONS** — start M6a immediately; M6b proceeds once the CTO confirms ADR-004
  (Supabase Storage) and the PDF-first scope.
