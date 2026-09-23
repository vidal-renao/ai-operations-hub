# Supabase bootstrap

This directory exists because the original M1–M6 schema was applied directly through Supabase MCP
before SQL migrations were committed to the repository.

For a **new Supabase project**:

1. Create/link the project.
2. Apply `hub_schema.sql` once. It is an idempotent catalog snapshot of the verified `hub` schema.
3. Run `pnpm db:migrate` from the repository root. That runs the normal versioned
   `supabase/migrations` history and then applies the RLS verification layer.
4. Run `pnpm db:seed` only for demo/test environments.
5. Run `pnpm verify` and confirm the RLS red-team test passes.
6. Configure workflow cron/Vault and external provider secrets from `RUNBOOK.md`.

The bootstrap is for empty/new projects only. Existing production uses Supabase migration history
as the authority; do not re-baseline production by hand.

Current ownership rule: application-owned relational objects live in schema `hub`; shared
`public` objects from unrelated projects are not modified.
