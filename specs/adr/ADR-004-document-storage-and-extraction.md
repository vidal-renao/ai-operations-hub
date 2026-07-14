# ADR-004 — Document storage & extraction (M6b Document Intelligence)

**Status:** Accepted (CTO mission 2026-07-14 — supersedes the M6b "DEFERRED" gate in spec 0008).
**Owner:** CTO · **Scope:** upload → extraction → indexing for PDF, images (JPG/PNG), Office (docx/xlsx).

## Context

FR-AI-05 needs the platform to ingest documents (manual uploads now; email attachments will reuse
this later) and make their content available as tenant-scoped RAG context. The original spec said
"upload → S3"; ADR-001 already retired AWS from the stack. Claude accepts PDF and images natively
(vision), but not Office binaries. There are data-residency commitments to prospective Swiss
clients and no organization-level ZDR agreement with Anthropic.

## Decisions

### 1. Storage: Supabase Storage, private bucket `hub-documents`
- Bucket is **private**, namespaced `hub-documents` (shared Supabase project — never touch other
  apps' buckets). Global size cap 32MB at the bucket level; stricter per-type caps in the app.
- Object path: `{tenantId}/{documentId}/{sanitized-filename}` — tenant isolation by path prefix,
  authorization by the RLS-protected `hub.document` row (all access goes through the API layer,
  which resolves the tenant first; no Storage-RLS policies needed pre-SSO because the browser
  never holds a Supabase session — it only ever sees **short-lived signed URLs**).
- **Upload is direct browser → Storage** via a signed *upload* URL created server-side
  (`document.createUploadUrl`, `docs.manage`). File bytes never pass through a Vercel function.
- Server-side reads (extraction) download via the service role; users get signed *download* URLs
  with short expiry (60s) when needed.
- Requires `SUPABASE_SERVICE_ROLE_KEY` in Vercel (server-only, never `NEXT_PUBLIC_*`).

### 2. Extraction path A — PDF & images: Claude native vision via `@hub/ai`
- No third-party OCR engine. `@hub/ai` gains `extractDocument()` — sends the file **inline
  (base64) per request** as a `document`/`image` content block + `extract`-style tool-use for a
  structured result `{ text, summary, doc_type, entities }`.
- Limits respected: **100 pages / 32MB request payload** (Anthropic PDF), **5MB per image**.
  Base64 inflates ~33%, so the app caps PDF uploads at **20MB** and images at **5MB**.
- Same M5 resilience as every LLM call: `llmBreaker` + `withTimeout(llmTimeoutMs())` — no
  parallel mechanism.

### 3. Extraction path B — Office (docx/xlsx): local pure-JS parse, then text-only AI
- Claude does not accept Office binaries. Parse locally with pure libraries (**no external
  service**): `mammoth` (docx → text), `xlsx`/SheetJS (workbook → per-sheet rows as text).
- App cap: **15MB** per Office file (larger spreadsheets parse slowly in a lambda and their text
  gets truncated for classification anyway; documented, revisit on demand).
- The parsed **text** (never the binary) then goes through the same `extract()` call for
  classification/summary — same breaker, same cost tracking. Output contract is identical to
  path A, so indexing (and every consumer) never distinguishes the origin.

### 4. No Anthropic Files API persistence
Content is sent inline per request and never persisted at the provider. Reason: no confirmed
organization-level ZDR agreement, and data-residency commitments to prospective Swiss clients.
Revisiting this is a **business** decision (CTO), not a technical one.

### 5. Processing is async on the existing `workflow_run` queue (per spec 0008)
- `document.confirmUpload` creates the `hub.document` row (`uploaded`) and enqueues a run of a
  per-tenant **system workflow** (`document-processing`, created lazily) whose graph is
  `trigger → action doc.process` with `{{trigger.documentId}}`.
- `doc.process` (new action handler): download → extract (path A or B by MIME) → chunk
  (~1200 chars, 200 overlap, paragraph-aware, header `«filename» — part i/n`) →
  `embedMany()` (Voyage, `embedBreaker`) → upsert `hub.embedding`
  (`source_type='document'`, `source_id=documentId`, `chunk_index`) → status `indexed`.
- Failure at any step: document → `failed` + reason; the run retries with the M5
  backoff/reaper machinery (a later successful attempt flips it back). Indexing has **no**
  silent-skip degradation (unlike query-time grounding): a document that can't be embedded is
  `failed`, visibly — zero-vector or unindexed-but-"ready" states would poison retrieval.
- `hub.embedding` uniqueness becomes `(tenant_id, source_type, source_id, chunk_index)`
  (migration 011) so multi-chunk sources upsert idempotently; existing single-chunk rows keep
  `chunk_index=0`.

### 6. Validation at the boundary
Strict whitelist (MIME **and** extension must both match): `application/pdf` (.pdf, ≤20MB),
`image/jpeg` (.jpg/.jpeg, ≤5MB), `image/png` (.png, ≤5MB),
`…wordprocessingml.document` (.docx, ≤15MB), `…spreadsheetml.sheet` (.xlsx, ≤15MB).
Everything else is rejected at `createUploadUrl` — before a signed URL ever exists.

## Cost & audit
- Ledger tags: `doc:extract:<pdf|image|docx|xlsx>:<caller>` and `doc:index:<caller>`
  (caller = `workflow` for the queue pipeline). Audits: `document.upload`,
  `document.extract`, `document.index` — metadata only (sizes, counts, types), never content.

## Consequences
- Email-attachment ingestion (the original product pipeline) can later call the same
  `doc.process` path — this ADR builds the reusable component, not the email integration.
- Poor-quality scans are best-effort (vision model); extraction is advisory, not authoritative.
- A 100-page PDF near the limits may exceed the runner's 30s LLM timeout and exhaust retries —
  documented as a known v1 limit (RUNBOOK); raising timeouts is an ops decision.
