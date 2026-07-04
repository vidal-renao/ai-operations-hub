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

## Hard rules (unchanged)
Tenant isolation via Postgres RLS — no cross-tenant reads, ever. Configuration over customization — no industry branches. AI only through `@hub/ai`, cost-tagged + audited. Every mutation audited. If anything is ambiguous, append to `specs/OPEN-QUESTIONS.md` and stop that thread — don't guess.

Begin with Phase A and show me your M0 plan first.
