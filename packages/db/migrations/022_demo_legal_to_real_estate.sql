-- Converts the legacy demo tenant to the approved real-estate demo tenant.
-- This is intentionally data-preserving: legal records, users and memberships remain
-- attached to the same tenant id. Run only after checking the existing hub baseline.
-- Record the original organization and Admin role values before applying; a
-- rollback after commit requires that snapshot. This migration must be run once.
BEGIN;

DO $convert_demo$
DECLARE
  demo_id uuid;
BEGIN
  SELECT id INTO demo_id FROM hub.organization
    WHERE slug = 'lex-partners-legal'
      AND name = 'Lex & Partners Legal'
      AND industry = 'legal'
    FOR UPDATE;

  IF demo_id IS NULL THEN
    RAISE EXCEPTION 'Expected Lex & Partners Legal demo tenant not found; inspect hub.organization';
  END IF;
  IF EXISTS (SELECT 1 FROM hub.organization WHERE slug = 'horizon-realty') THEN
    RAISE EXCEPTION 'Cannot convert demo tenant: horizon-realty already exists';
  END IF;

  UPDATE hub.organization
  SET name = 'Horizon Realty',
      slug = 'horizon-realty',
      industry = 'real_estate',
      active_modules = ARRAY['real_estate', 'crm', 'documents']::text[],
      updated_at = now()
  WHERE id = demo_id;

  UPDATE hub.role
  SET permissions = ARRAY['real_estate.*', 'crm.*', 'documents.*']::text[],
      updated_at = now()
  WHERE tenant_id = demo_id AND name = 'Admin';
END
$convert_demo$;

COMMIT;
