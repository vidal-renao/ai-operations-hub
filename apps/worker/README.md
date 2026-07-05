# ai-ops-hub-worker

Standalone BullMQ consumer for workflow runs. **Never** runs inside Vercel — serverless
functions cannot host a long-lived queue consumer.

## Architecture

```
Vercel (tRPC workflow.run) ──enqueue──▶ Upstash Redis (eu-west-1, rediss://)
                                             │
                              Railway EU: ai-ops-hub-worker (this app)
                                             │
                              Supabase Postgres (DIRECT connection)
```

## Environment (Railway)

| Var | Value | Notes |
|---|---|---|
| `REDIS_URL` | `rediss://default:…@…upstash.io:6379` | TLS. Free tier (10k cmds/day) = dev/staging ONLY; prod needs a paid plan — BullMQ polls constantly. |
| `DATABASE_URL` | **DIRECT** Supabase connection (`db.<ref>.supabase.co:5432`) | NOT the pooled `pooler.supabase.com` URL — Supavisor transaction mode breaks prepared statements for always-on processes. The worker refuses to boot with a pooler URL. Pooled stays Vercel-only. |
| `ANTHROPIC_API_KEY` | `sk-ant-…` | For `ai` nodes via `@hub/ai`. |

## Deploy (Railway, EU region)

1. Railway → New Service → Deploy from GitHub repo (`ai-operations-hub`).
2. Settings → **Root Directory: leave empty** (build context = monorepo root),
   **Dockerfile Path: `apps/worker/Dockerfile`**, **Region: EU (Amsterdam)**.
3. Set the three env vars above.
4. Deploy — logs must show `listening on queue 'hub-workflow'`.

## Local dev

```bash
pnpm --filter @hub/worker dev   # tsx watch, reads .env.local from repo root
```

## Tenant safety

Every job carries `tenantId`; the processor and ALL handlers touch the DB exclusively
through `withTenant()` (`SET LOCAL app.tenant_id`). A query outside that wrapper is a
P0 security bug.
