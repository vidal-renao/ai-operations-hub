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
END $$;
SQL

psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -q -f supabase/baseline/hub_structure.sql
echo "ci-db-init: baseline applied"

# Migrations written in the repo but NOT yet applied to the live project, so absent from the
# baseline snapshot. Remove an entry once the migration is live and the baseline is regenerated.
for migration in supabase/migrations/hub_023_invitation.sql supabase/migrations/hub_024_org_setting.sql supabase/migrations/hub_025_crm_sector_base.sql supabase/migrations/hub_026_crm_document_links.sql supabase/migrations/hub_027_it_msp_crm.sql supabase/migrations/hub_028_real_estate_crm.sql supabase/migrations/hub_029_hotel_crm.sql supabase/migrations/hub_030_msp_service.sql supabase/migrations/hub_031_crm_document_work_links.sql supabase/migrations/hub_032_hotel_web_booking.sql supabase/migrations/hub_033_sector_revoke_api_grants.sql; do
  psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -q -1 -f "$migration"
  echo "ci-db-init: applied pending $migration"
done
