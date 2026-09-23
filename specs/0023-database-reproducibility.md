# 0023 — Database reproducibility and migration-history integrity

**Status:** APPROVED · **Owner:** CTO / Principal Engineer · **Date:** 2026-09-23

## Problem

The production `hub` schema contains the M1–M6 foundation that was originally applied through
Supabase MCP before equivalent SQL migration files were committed. Later migrations 013–019 were
committed, but their local filenames initially did not match the timestamps recorded by Supabase.
A new environment therefore could not be reproduced reliably from the repository alone.

## Contract

1. **Supabase migration history is authoritative** for already-provisioned environments.
2. A new/empty Supabase project is initialized once from
   `supabase/bootstrap/hub_schema.sql`, generated from the verified production catalog.
3. The bootstrap must reproduce the current application-owned database contract:
   - schema `hub`;
   - relational tables/columns/defaults;
   - constraints and indexes;
   - `hub.itsm_ticket_seq`;
   - functions and trigger;
   - RLS enable/force flags and policies;
   - effective API-role schema/table/sequence grants;
   - the private `hub-documents` Storage bucket.
4. Environment-specific infrastructure is **not** fabricated in the bootstrap. pg_cron/pg_net
   scheduling, Vault values and external credentials are configured from the runbook.
5. After bootstrap, normal schema evolution uses versioned files in `supabase/migrations` and the
   root `pnpm db:migrate` command.
6. `pnpm verify` must compare committed `hub_*` migration filename version+name pairs with
   `supabase_migrations.schema_migrations` and fail on drift.
7. The package-local legacy migration stub must fail closed rather than reporting false success.

## Security boundary

The shared Supabase project also hosts unrelated applications. Database automation must not migrate,
rename, drop or re-baseline unrelated objects in `public` or other application schemas. The
Supabase-managed Storage schema may only be touched for the named private `hub-documents` bucket.

## Acceptance

- Repository versions/names for all current `hub_013`–`hub_019` migrations exactly match
  production Supabase history.
- `pnpm migration-check` is part of `pnpm verify`.
- The bootstrap includes the ticket-number sequence required by the production trigger.
- The bootstrap preserves the locked `authenticate_api_key(text)` function privilege boundary.
- README, AGENTS, CLAUDE and RUNBOOK describe one consistent migration path.
- Existing production data is not rewritten as part of this remediation.
