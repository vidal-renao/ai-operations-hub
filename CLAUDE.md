# CLAUDE.md — Operating instructions for Claude Code

You are the implementing engineer for **AI Operations Hub**. You work **Spec-Driven**: the files in `/specs` are the contract. Read them before writing any code, and treat any conflict between code and spec as a spec-wins bug.

## Golden rules

1. **Spec first.** If a requirement is not in `/specs`, do not invent it — open `specs/OPEN-QUESTIONS.md`, add the question, and stop that thread. Never guess business logic.
2. **Multi-tenant safety is sacred.** Every tenant-scoped table has RLS. Every query runs inside a transaction that has `SET LOCAL app.tenant_id`. A query that could read another tenant's data is a **P0 security bug** — do not merge it.
3. **Configuration over customization.** No `if (industry === 'hotel')` branches in feature code. Industry differences live in `config/industry.templates.json` and the module registry. If you feel the urge to branch on industry, you are modeling it wrong.
4. **No premature abstraction, no premature modules.** Build the module registry + one real module (ITSM) end-to-end before generalizing.
5. **Small, verifiable steps.** One task from `specs/0005-tasks.md` per change. Run `pnpm verify` before you consider a task done.

## Definition of Done (per task)

- [ ] Types are strict — no `any`, no `@ts-ignore` without a `// SAFETY:` note.
- [ ] `pnpm verify` passes (typecheck + eslint + vitest + `rls-check`).
- [ ] New tenant-scoped tables ship with an RLS policy **and** a failing-cross-tenant test.
- [ ] New API procedures have Zod input/output schemas.
- [ ] User-facing strings go through the i18n layer (EN + ES + DE) for production-complete flows.
- [ ] The relevant task in `specs/0005-tasks.md` is checked off with the commit SHA.

## Code conventions

- **Language:** TypeScript strict everywhere. React Server Components by default; `"use client"` only when interactive.
- **Data access:** only through `@hub/db` repositories. No raw SQL in the web app. No ORM calls in React components — go through a tRPC procedure or server action.
- **Validation:** Zod at every boundary (API input, env vars, config file loading, LLM structured output).
- **AI calls:** only through `@hub/ai` gateway. Never import an LLM SDK directly in feature code. Every call passes `tenantId`, `agentId`, and a `costTag` for the cost ledger.
- **Errors:** typed `Result`/`TRPCError`; never throw raw strings. Log with `tenantId` + `traceId`, never with PII in the message.
- **Styling:** Tailwind + tokens from `design/tokens.json`. Never hardcode a hex that exists as a token.
- **Naming:** files `kebab-case`, types `PascalCase`, tRPC routers `camelCase`. DB tables `snake_case`, always prefixed by domain (`itsm_ticket`, `crm_contact`).

## Database layout — shared Supabase project (do not get this wrong)

The database lives in Supabase project `focgfmhgfmhmcbywwsej` (eu-west-1). The account is a **Hobby plan (max 2 projects)**, so this Supabase project is **shared with other, unrelated applications** (Ticket System, among others) that own tables in `public` and other schemas.

- **Every table of this project lives in the Postgres schema `hub`** (`pgSchema('hub')` in Drizzle). The schema name is the namespace alias that isolates us from the other apps.
- **Never create, read, or migrate tables in `public`** or any schema other than `hub`. A table outside `hub` is a collision risk with the other apps sharing the database.
- New Supabase projects are bootstrapped once from `supabase/bootstrap/hub_schema.sql`; after that, versioned SQL in `supabase/migrations` plus `pnpm db:migrate` is authoritative. RLS verification and seeds target `hub.*`. The only deliberate non-`hub` database touch is the private Supabase Storage bucket `hub-documents`. pg_cron/pg_net are database-global extensions — shared with the other apps; our cron job is named `workflow-runner`, do not touch jobs we did not create.

## The dynamic menu (do not get this wrong)

The sidebar is rendered from `resolveNavigation({ tenant, user })` in `packages/modules`. It:
1. Loads the tenant's `activeModules`.
2. For each active module, reads its `manifest.nav` entries.
3. Filters each entry by the user's permissions (`rbac.json` + tenant role assignments).
4. Orders sections by the stable global order in `config/nav.order.json` (Dashboard → primary objects → AI → Administration), so muscle memory transfers across industries.

There is **no per-industry menu file**. Industry only selects *which modules are active by default*.

Every `requiredPermission` a manifest nav entry references **must exist in `config/rbac.json`** — a
manifest may not reference an undefined permission (enforced by a test in `pnpm verify`). A nav entry
a seeded tenant can see must resolve to a real screen, never a 404 (ship it, scaffold truthfully,
or gate it out). Authentication is Supabase Auth per ADR-007; tenant authorization always comes
from server-resolved active membership + role, never from a client slug. See `AGENTS.md` for the
current section map and shipped architecture.

## Security checklist (run mentally on every PR)

- Does this query set `app.tenant_id`? Is the table RLS-protected?
- Does this endpoint check the caller's permission, not just their authentication?
- Are AI prompts constructed with tenant-scoped retrieval only?
- Are secrets read from env/secret-manager, never committed?
- Is every mutation written to the audit log?

## When you are unsure

Stop. Add the question to `specs/OPEN-QUESTIONS.md` with context and your recommended option. Do not silently pick. The human CTO reviews that file.
