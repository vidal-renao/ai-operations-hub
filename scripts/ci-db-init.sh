#!/usr/bin/env bash
# Prepares a THROWAWAY Postgres (CI service container) with the hub schema (OQ-016).
# Refuses anything that is not a local database, so it can never touch the shared project.
set -euo pipefail

: "${DATABASE_URL:?DATABASE_URL is required}"

host="$(node -e 'process.stdout.write(new URL(process.env.DATABASE_URL).hostname)')"
case "$host" in
  localhost|127.0.0.1|::1|postgres) ;;
  *) echo "ci-db-init: refusing non-local host '$host'" >&2; exit 1 ;;
esac

# Supabase-style roles that the baseline GRANTs to (they pre-exist on a Supabase project).
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 <<'SQL'
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN CREATE ROLE anon NOLOGIN; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN CREATE ROLE authenticated NOLOGIN; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN CREATE ROLE service_role NOLOGIN BYPASSRLS; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'hub_crm_runtime') THEN
    CREATE ROLE hub_crm_runtime LOGIN PASSWORD 'runtime' NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE NOREPLICATION;
  END IF;
END $$;
SQL

psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -q -f supabase/baseline/hub_structure.sql
for migration in supabase/migrations/hub_0{23,24,25,26,27,28,29,30}_*.sql; do
  psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -q -f "$migration"
done

# Subsequent CI steps use the unprivileged RLS role for application reads/writes.
# The privileged URL is retained only for seed and maintenance operations.
if [[ -n "${GITHUB_ENV:-}" ]]; then
  printf 'DATABASE_SERVICE_URL=%s\n' "$DATABASE_URL" >> "$GITHUB_ENV"
  printf 'DATABASE_URL=postgresql://hub_crm_runtime:runtime@localhost:5432/postgres?sslmode=disable\n' >> "$GITHUB_ENV"
fi
echo "ci-db-init: baseline and additive CRM migrations applied to local throwaway database"
