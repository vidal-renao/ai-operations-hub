# ADR-005 — Voyage AI as the real embedding provider behind `embed()`

**Status:** Accepted — verified end-to-end in production 2026-07-14.
**Owner:** CTO · **Implemented:** 3897536 → f00aa44 (provider), 5a7518b/0793644 (D.3 verification)

## Context

Since M4 the `@hub/ai` gateway exposed `embed()` with a **stub** provider: `hub.embedding`
existed (1536-dim, OpenAI-shaped) but held 0 rows, and agent/copilot grounding silently
skipped retrieval. M6a (Agent Builder) made real RAG grounding necessary.

## Decision

1. **Provider: Voyage AI `voyage-4-lite`, 1024 dimensions** (fetch-based client in
   `packages/ai/src/voyage.ts`, no SDK). `hub.embedding` migrated 1536 → `vector(1024)`
   (migration 010, loss-free — table was empty), HNSW cosine index recreated.
2. **Contract preserved:** no `VOYAGE_API_KEY` → stub marker, callers unchanged; key set →
   real vectors; failures throw typed errors (`EmbedTimeoutError`/`EmbedHttpError`) for the
   caller's breaker. `embedMany()` (batch, `input_type=document`) refuses to run without a key.
3. **M5 resilience reused:** native `AbortSignal` timeout (`EMBED_TIMEOUT_MS`, default 15s);
   `embedBreaker` = same `CircuitBreaker` class as the LLM guard but a **separate failure
   domain** (Voyage down must not open the Anthropic breaker). BOM/trim key sanitization
   (regression class of 9dbf89f).
4. **Degradation contract:** `resolveGrounding()` NEVER fails a run — stub, provider error,
   timeout, or open breaker → grounding skipped with the reason recorded in `steps`;
   success → context chunks + billable usage.
5. **Cost:** ~$0.02/1M tokens, estimated per call. Ledger tags: `agent:<id>:embed`
   (query-time grounding, written in the **same tx** as the run row — also on the failure
   path) and `embed:reindex` (indexing).

## Verification (Fase D, production)

| # | Check | Evidence |
|---|---|---|
| D.3 | Demo tickets indexed | 3 × novatech-msp tickets → `hub.embedding` (1024-dim), cost `embed:reindex` (126 tokens), audit `vectorstore.reindex` |
| D.2 | Real agent grounding | run `785bf49b` succeeded: steps `retrieve (voyage-4-lite, chunks: 3)` → `complete`; answer cites TICK-0001/2/3; embed + test ledger rows in same tx |
| D.1 | Copilot no-regression | `/api/copilot/stream` streams grounded answers (`sources: 3`) |
| D.4 | Embed billed, LLM fails after | run `15c2ab46` (2026-07-14 18:11 UTC): embed billed (10 tokens, voyage-4-lite) → `complete` 404 (induced invalid model) → run `failed` persisted **with** the embed ledger row, identical `created_at` (single tx). Same pattern as run `62996926` (2026-07-13). |

D.3 note: `VOYAGE_API_KEY`/`DATABASE_URL` are *sensitive* Vercel env vars (not pullable),
so the CTO-approved indexer ran once inside production via a temporary ACCESS_KEY-gated
route (5a7518b), removed immediately after the verified run (0793644). The durable entry
points are `src/lib/verify/index-demo-tickets.ts` + the `verify:index-demo` CLI script.

## Consequences

- Real RAG for agents/copilot; retrieval quality bounded by `voyage-4-lite` until re-evaluated.
- A second external AI dependency: mitigated by the degradation contract (runs never fail
  because grounding is unavailable) and the separate breaker domain.
- The demo indexer is verification infrastructure only — the production ingestion pipeline
  (chunking, metadata, citable sources, `knowledge_source`) is designed in M6b, not here.
