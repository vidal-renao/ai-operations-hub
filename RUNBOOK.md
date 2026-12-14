# RUNBOOK — Orchestrated bootstrap for Claude Code

> Copy everything below the line into Claude Code as the **first message**. It assumes the operator's `gh`, `vercel`, and `supabase` CLIs are already logged in. Claude Code executes the sequence, pausing at the approval gates.

---

You are the senior engineer building **AI Operations Hub**. We work as orchestrating engineers: you run the commands, I approve at the gates. The `/specs` folder is the contract; read `CLAUDE.md` and `specs/0000`→`0005` before acting. Stack is **Vercel + Supabase + GitHub** (see `specs/0002-architecture.md` §0).

Work through these phases. **Stop for my approval at each 🔔 GATE.** Never print secrets to the log.

## Phase A — Local repo (M0)
1. `git init`; add a Node `.gitignore`; keep the existing `/specs`, `/config`, `/design`, `CLAUDE.md`, `PROMPT.md`.
2. Scaffold the pnpm monorepo per `specs/0002` §1: `apps/web` (Next.js 15, App Router, TS strict), `packages/{db,core,modules,ai,ui}`.
3. Wire `pnpm verify` (typecheck + lint + test + `rls-check`) and a GitHub Actions workflow that runs it.
4. Add `@hub/core` config loader that Zod-validates every `config/*.json` at boot.
5. `pnpm install`, `pnpm verify` must pass.
🔔 **GATE A** — show me the tree + a green `pnpm verify` before continuing.

## Phase B — GitHub
1. `gh repo create ai-operations-hub --private --source=. --remote=origin`.
2. Initial commit + `git push -u origin main`.
3. Confirm the Actions run is green on GitHub.
🔔 **GATE B** — give me the repo URL.

## Phase C — Supabase
1. `supabase init`; create/link the project (`supabase link` — ask me for the project ref if not obvious).
2. Enable the `vector` extension. Create the M1 tables (`organization`, `user`, `membership`, `role`) via Drizzle migrations under `packages/db`.
3. Generate + apply the RLS policy for every `@tenant` table (`packages/db` `rls:apply`), and the `SET LOCAL app.tenant_id` transaction wrapper.
4. Implement `rls:check` (introspect policies + red-team cross-tenant read = 0 rows) and add it to `pnpm verify`.
5. `supabase db push`; then `pnpm db:seed` to create the 3 demo tenants (Hotel, IT, Legal).
🔔 **GATE C** — show `rls:check` passing and the cross-tenant test failing to read.

## Phase D — Vercel
1. `vercel link` (root directory = `apps/web`).
2. Set env vars via `vercel env add` for all 3 environments, values from Supabase (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `DATABASE_URL`, plus AI keys). See `.env.example`. **Service-role key: Production/Preview server only.**
3. `vercel --prod` for the first deploy; confirm the app boots and Supabase Auth login works.
🔔 **GATE D** — give me the deployment URL.

## Phase E onward — features
From here follow `specs/0004-plan.md` milestone by milestone (M1 exit → M2 dynamic menu → M3 ITSM → …), taking the top unchecked task in `specs/0005-tasks.md`, running `pnpm verify`, committing (Vercel auto-deploys previews per PR), and checking the task off with the SHA.

## Deployments (day-2)

Production deploys are **automatic**: push to `main` → GitHub → Vercel build → production
(`ai-operations-hub-zeta.vercel.app`). PR branches get preview deploys. The fastest signal
that the cycle ran is the **Vercel commit status** on the GitHub commit.

- `vercel --prod` (CLI) is **bootstrap-only** (Phase D step 3). Do not use it as the regular
  deploy path — a CLI deploy bypasses the Git integration and hides a broken auto-deploy.
- If a push does not produce a deployment: check Vercel → Settings → Git (repo must be
  connected, Production Branch = `main`) and that Ignored Build Step is empty/default.
- Auto-deploy verified 2026-07-07 after Git reconnection (Fase 0 hardening, last open item —
  closed): commit `be677ad` → deployment `dpl_Ee8aDexnjPKMCZeeCcNrZbF8EJzr`, source=git,
  target=production.
- Note: Vercel/CI install with `--frozen-lockfile` (no workspace re-resolution). A repo
  state can build green in CI yet break `pnpm install` on a fresh clone — this happened
  with the phantom `@hub/queue` dep left by the M5 pivot (see ADR-001, fixed 2026-07-07).
  After deleting a workspace package, always run a plain `pnpm install` once to prove
  fresh-clone installability.

## Access gate (demo-mode protection, pre-SSO)

Until real SSO (T-0105) the whole app is behind a shared `ACCESS_KEY` enforced by
`apps/web/src/middleware.ts`. It admits a request with a valid `hub_access` cookie
(HMAC of the key) or an `x-access-key: <ACCESS_KEY>` header. Excluded (still public):
`/api/cron/*` (HMAC-authed) and `/api/health/*`. Fails **closed** if `ACCESS_KEY` is unset.

- Humans: open the app → `/gate` → enter the key → cookie set for 30 days.
- Automation / curl / E2E: send header `x-access-key: <ACCESS_KEY>`.
- Rotate: update `ACCESS_KEY` in Vercel (Production) with `printf '%s' '<key>' | vercel env add ACCESS_KEY production` (avoid a trailing newline/BOM), then redeploy. Existing cookies invalidate automatically (token is derived from the key).
- The key lives in Vercel env + local `.env.local` (gitignored). Never commit it.

## Operating the workflow cron (M5 — Postgres queue + pg_cron)

See `specs/adr/ADR-001-postgres-queue-pg-cron.md` for the design. Day-2 operations:

### Verify the cron is alive
- `GET https://ai-operations-hub-zeta.vercel.app/api/health/cron` →
  `{ status: ok | degraded | down, lastSuccessfulTick, queuedRuns, oldestQueuedAgeSeconds }`.
  `degraded` = last tick > 2 min; `down` = > 5 min (pg_cron dead, deploy broken, or secret mismatch).
- In Supabase SQL editor (read-only):
  `SELECT * FROM cron.job_run_details WHERE jobid = (SELECT jobid FROM cron.job WHERE jobname='workflow-runner') ORDER BY start_time DESC LIMIT 10;`
  and HTTP results: `SELECT id, status_code, created FROM net._http_response ORDER BY created DESC LIMIT 10;`
  (200 = healthy; 401 = secret mismatch; 404 = route not deployed).

### Rotate CRON_SECRET
1. Generate a new 32-byte hex secret.
2. Supabase SQL editor: `SELECT vault.update_secret((SELECT id FROM vault.secrets WHERE name='cron_secret'), '<new value>');`
3. Vercel → Settings → Environment Variables → update `CRON_SECRET` (Production) → redeploy.
4. Order matters ≤1 min of 401s either way; verify with `/api/health/cron` afterwards.

### Runs stuck in `queued`
- Health endpoint `down` → cron/deploy problem (see above), not a queue problem.
- Health `ok` but `oldestQueuedAgeSeconds` grows → check `next_retry_at` (backoff window)
  and `attempts` vs `max_attempts`:
  `SELECT id, status, attempts, max_attempts, next_retry_at, error FROM hub.workflow_run WHERE status='queued' ORDER BY created_at;`
### Runs stuck in `running` (zombies)
Auto-healed. Each runner tick, before claiming, the **reaper** reclassifies every
`running` row: one past the visibility timeout (`RUN_VISIBILITY_TIMEOUT_SEC`, default
600s) is requeued if it has attempts left, or failed as `stale_run` if exhausted.
Audited as `workflow.run.reap_requeued` / `workflow.run.reap_failed`; logged as
`stale run requeued` / `stale run failed`.
- Inspect: `SELECT id, status, attempts, max_attempts, started_at, error FROM hub.workflow_run WHERE status='running' ORDER BY started_at;`
- Tune the window: set `RUN_VISIBILITY_TIMEOUT_SEC` in Vercel env (lower = faster reclaim, risk of reaping a genuinely slow run; must exceed the 60s lambda max).
- Manual override is normally unnecessary; only if the cron itself is down (see health).

### Logs
Vercel → project → Logs, filter `"src":"workflow-runner"`. One JSON line per event:
`run succeeded` / `run requeued with backoff` / `run failed permanently` / `unauthorized cron request rejected`.

## Embeddings / RAG (Voyage AI — ADR-005)

- Provider `voyage-4-lite` (1024-dim) behind `embed()`/`embedMany()` in `@hub/ai`.
  `VOYAGE_API_KEY` lives in Vercel Production as a **sensitive** var (not pullable).
- **Degradation contract:** if the key is missing, Voyage is down, or the embed breaker is
  open, grounding is *skipped* (reason recorded in the run's `steps`) — agent/copilot runs
  never fail because of embeddings. A run with `steps[0].chunks: 0` after indexing usually
  means embedding degradation, not empty data.
- Cost ledger tags: `agent:<id>:embed` (query-time, same tx as the run row — written on
  success AND on LLM-failure paths) and `embed:reindex` (indexing). Sanity query:
  `SELECT cost_tag, model, total_tokens FROM hub.ai_cost_ledger WHERE model LIKE 'voyage%' ORDER BY created_at DESC;`
- Re-index demo tickets (verification only, demo tenants hard-allowlisted):
  `pnpm --filter @hub/web verify:index-demo` — needs `DATABASE_URL` + `VOYAGE_API_KEY`
  in `.env.local`. Idempotent (upserts).

## Document Intelligence (M6b — ADR-004)

Upload → extract → index pipeline for PDF / JPG / PNG / DOCX / XLSX at `/documents`.

- **Limits (enforced at `document.createUploadUrl`, mirrored in the UI picker):**
  PDF ≤ 20MB (≤100 pages effective), JPG/PNG ≤ 5MB, DOCX/XLSX ≤ 15MB. MIME and
  extension must both match the whitelist; everything else is rejected before a
  signed URL exists. Bucket `hub-documents` (private, 32MB hard cap, created via SQL).
- **Env:** requires `SUPABASE_SERVICE_ROLE_KEY` (server-only) besides the existing vars —
  signed upload/download URLs and pipeline downloads fail closed without it.
- **Flow:** browser PUTs directly to Storage via signed URL (bytes never cross Vercel) →
  `document.confirmUpload` verifies the object and enqueues a run of the per-tenant
  system workflow `document-processing` (`doc.process` node) on the M5 queue → the cron
  runner extracts (Claude native for pdf/image; local mammoth/SheetJS for Office),
  chunks (1200/200), embeds via Voyage, and flips the document to `indexed`.
- **Diagnosing `failed`:** the reason is on the document row (`error`, also shown in the
  UI) and in the run's step log:
  `SELECT status, error, steps FROM hub.workflow_run WHERE workflow_id IN (SELECT id FROM hub.workflow WHERE name='document-processing') ORDER BY created_at DESC LIMIT 5;`
  Typical causes: LLM timeout on a heavy PDF (30s `LLM_TIMEOUT_MS` — known v1 limit),
  open breaker (Anthropic or Voyage — separate domains), missing `VOYAGE_API_KEY`
  (indexing NEVER silently skips — a doc that can't embed is `failed`, by design).
  Billable usage already incurred is still ledgered on failure (`doc:extract:*`).
- **Re-process:** UI button on a failed document, or `document.reprocess` (docs.manage) —
  re-enqueues the same document; chunks upsert idempotently, stale tails are pruned.
- **Cost tags:** `doc:extract:<pdf|image|docx|xlsx>:workflow`, `doc:index:workflow`.
  Audits: `document.upload`, `document.extract`, `document.index`, `document.reprocess`
  (metadata only — content and vectors are never logged).
- **Who sees document content:** agents only with the `read_documents` tool cleared by
  BOTH caller and agent permissions (`docs.view`) — without it, document chunks are
  excluded from retrieval at the SQL level. The Copilot panel still grounds on the
  recent-tickets list (M4 design, not embedding-based), so its "grounded on N sources"
  does NOT include documents yet — that lands with the Copilot RAG refactor, documented
  here deliberately (E.3).

## Real login operations (T-1055 — Proposed until the cutover is approved and executed)

Context: `docs/runbooks/entra-login-setup.md` (setup), `docs/runbooks/cutover-entra.md` (cutover and rollback), ADR-006. Nothing here has been run against production.

### Add a tenant (organization) to the platform
- Tenants and roles are not created by login. Use the seed/admin path that exists for the tenant, then give it users (next section). Do not branch on industry in code (`CLAUDE.md` rule 3).
- **Unknown:** there is no verified self-service "create tenant" procedure in the repo today; confirm with the CTO before documenting one.

### Add users to a tenant
- Normal path: a tenant admin invites from `/app/<tenant>/admin/users` (T-0701a); the invitee signs in with that Microsoft account and the membership is created at login. No email is sent; share the `/login` URL.
- Bootstrap / emergency path (first Owner): `pnpm --filter @hub/db provision-users <file.json>`; dry run by default, `--apply --confirm-host <host>` to write. Needs explicit CTO approval for the shared project. Keep the real file outside the repo.

### Allow another Entra directory (IdP)
- Add its Directory ID (UUID) to `AUTH_ALLOWED_ENTRA_TENANTS` (comma-separated, lowercase) in Vercel and redeploy. Empty = nobody can sign in.
- Run `pnpm --filter @hub/web auth:preflight` first. Whether users of a foreign directory can consent on their own depends on that directory's policy (**Unknown** until tested).
- Only Microsoft Entra ID is implemented. Another identity provider is **not supported** (would need a new ADR).

### Diagnose a broken login
Rejections are logged as `sign-in rejected` with a `reason` (never the email). Meaning:
| reason | Cause | Action |
|---|---|---|
| `tenant_not_allowed` | Entra directory not in `AUTH_ALLOWED_ENTRA_TENANTS` | Add it (above) if intended |
| `invalid_tid` / `issuer_tid_mismatch` | Malformed or inconsistent token issuer; personal accounts | Check the app registration account type and `AUTH_MICROSOFT_ENTRA_ID_ISSUER` |
| `missing_claims` | Token lacks `sub` | Check the app registration and the token claims |
| `missing_email` | The Entra user has no `mail` attribute (OQ-040) | The user is sent to `/login?error=MissingEmail` with an explicit message. Ask the Microsoft 365 admin to set `mail` (`entra-login-setup.md` §1.5) |
| `unknown_user` | No `hub.user` and no usable invitation | Invite the user or provision the first Owner |
| `no_membership` | `hub.user` exists without an active membership | Restore/create the membership; check the user is not suspended |
| `already_linked` | The user is linked to another Microsoft identity | CTO decision; do not edit `hub.account` by hand |
| `invitation_expired` / `invitation_revoked` / `invitation_tid_mismatch` / `invitation_unusable` | Invitation problem | Create a new invitation (check `expected_entra_tid`) |
Other checks: `AUTH_URL` and the redirect URI `<AUTH_URL>/api/auth/callback/microsoft-entra-id` match the registration; the client secret has not expired (an expired secret = login outage); env values have no trailing newline or BOM; while the gate is active (kept through the cutover, OQ-039 A), users also need the gate key.

### Emergency rollback
Set `AUTH_MODE=demo` in Vercel (Production) and redeploy. Warning: the demo owner (`['*']`) returns for anyone who passes the gate. Full criteria and side effects: `docs/runbooks/cutover-entra.md` §4–5.

## Hard rules (unchanged)
Tenant isolation via Postgres RLS — no cross-tenant reads, ever. Configuration over customization — no industry branches. AI only through `@hub/ai`, cost-tagged + audited. Every mutation audited. If anything is ambiguous, append to `specs/OPEN-QUESTIONS.md` and stop that thread — don't guess.

**New production endpoints require CTO approval — no exceptions for "temporary".**
If a task is blocked because sensitive env vars (`DATABASE_URL`, `VOYAGE_API_KEY`, …)
cannot be pulled to a local environment, the resolution is to ASK the CTO (provide the
secret locally, run it from an environment that has it, or explicitly approve an
endpoint) — never to unilaterally expose new functionality through a production route,
however gated or short-lived. Precedent: `/api/admin/verify-index` (2026-07-14, live
5m58s, only operator traffic — verified via runtime logs) worked, but the decision was
not the implementer's to make.

Begin with Phase A and show me your M0 plan first.
