# ADR-001 — Postgres queue + pg_cron replaces BullMQ/Redis + Railway worker

**Status:** ACCEPTED · **Date:** 2026-07-06 · **Owner:** CTO · **Milestone:** M5

## Context

M5's original design (spec 0002 §Jobs, plan 0004 §M5) queued workflow runs in BullMQ
backed by Upstash Redis, consumed by a long-lived worker on Railway. That added two
paid external services, two new failure domains, and deployment infra we did not have
— all to move rows that already live in Postgres.

## Decision

`hub.workflow_run` **is** the queue. `status` is the state machine
(`queued → running → succeeded | failed`), and a `pg_cron` job (`workflow-runner`,
every minute) uses `pg_net` to POST to `/api/cron/workflow-runner` on Vercel, which:

1. Authenticates the request via **HMAC-SHA256 over an epoch timestamp**
   (`x-cron-timestamp` / `x-cron-signature`, ±30s anti-replay window, constant-time
   compare). The secret lives in **Supabase Vault** (`cron_secret`) and in Vercel env
   (`CRON_SECRET`). `ALTER DATABASE … SET` was rejected by Supabase (`permission
   denied`), which is why Vault is the mechanism.
2. Touches `hub.cron_heartbeat` (singleton row) — `/api/health/cron` reports
   `ok | degraded | down` from its age.
3. Claims one run with `UPDATE … WHERE id IN (SELECT … FOR UPDATE SKIP LOCKED)` —
   atomic and idempotent under concurrent ticks — incrementing `attempts`.
4. Executes the graph inside `withTenant(tenantId)` (RLS + same-tx audit preserved).
5. On failure: requeues with exponential backoff (60s·2^n, cap 15 min) via
   `next_retry_at` until `max_attempts` (3), then marks `failed` permanently.

## Trade-offs accepted

- **≤1 min latency** before a queued run starts (cron granularity). Fine for v1.
- **Throughput ceiling**: 1 run/tick serially within a 60s lambda. Raise the claim
  limit or fan out when NFR-SCALE requires it.
- **Shared-DB blast radius**: pg_cron/pg_net are database-global on the shared Hobby
  project. Mitigation: we own exactly one job (`workflow-runner`) and never touch
  others; heartbeat + health endpoint expose silent cron death (also covers Hobby
  auto-pause).
- **Per-instance circuit breaker**: LLM breaker state (5 failures → open 60s) is per
  lambda instance, not shared. Good enough — its job is to keep a broken provider
  from eating the tick budget.

## Mitigations shipped with this ADR

| Risk (CTO audit) | Mitigation |
|---|---|
| Static Bearer replayable | HMAC + timestamp, ±30s window, constant-time compare |
| pg_cron dies silently / Hobby pause | `hub.cron_heartbeat` + `GET /api/health/cron` |
| Failed run lost or stuck | attempts/max_attempts/next_retry_at + backoff requeue |
| LLM outage hangs runs | 30s timeout + circuit breaker, typed errors |
| Unreadable prod logs | one-line JSON logs (`src=workflow-runner`), no PII |
| Pooler vs prepared statements | `prepare: false` on every postgres.js client |

## Supersedes

- `packages/queue` (BullMQ) — deleted.
- `apps/worker` (Railway consumer) — deprecated at pivot, deleted 2026-07-07 (never deployed).
- RUNBOOK "Jobs: BullMQ + Redis" row in the stack table (spec 0002 §0 note added).

**Post-pivot residue (fixed 2026-07-07):** the pivot commit deleted `packages/queue` but
left `"@hub/queue": "workspace:*"` in `apps/web` and `apps/worker` package.json. A plain
`pnpm install` on a fresh clone failed with `ERR_PNPM_WORKSPACE_PKG_NOT_FOUND`; Vercel and
CI never caught it because both install with `--frozen-lockfile`, which skips workspace
re-resolution. Fixed by removing the entries, deleting `apps/worker` entirely, and
regenerating the lockfile.
