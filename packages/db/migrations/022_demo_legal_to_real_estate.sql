-- Converts the legacy demo tenant to the approved real-estate demo tenant.
-- This is intentionally data-preserving: legal records, users and memberships remain
-- attached to the same tenant id. Run only after checking the existing hub baseline.
-- The migration aborts if horizon-realty already exists. To reverse it manually,
-- change the organization back to lex-partners-legal/legal and restore the prior
-- active_modules/role permissions from the pre-migration snapshot.
BEGIN;

DO $preflight$
BEGIN
  IF EXISTS (SELECT 1 FROM hub.organization WHERE slug = 'lex-partners-legal')
     AND EXISTS (SELECT 1 FROM hub.organization WHERE slug = 'horizon-realty') THEN
    RAISE EXCEPTION 'Cannot convert demo tenant: both lex-partners-legal and horizon-realty exist';
  END IF;
END
$preflight$;

UPDATE hub.organization
SET name = 'Horizon Realty',
    slug = 'horizon-realty',
    industry = 'real_estate',
    active_modules = ARRAY['real_estate', 'crm', 'documents']::text[],
    updated_at = now()
WHERE slug = 'lex-partners-legal';

UPDATE hub.role AS role
SET permissions = ARRAY['real_estate.*', 'crm.*', 'documents.*']::text[],
    updated_at = now()
FROM hub.organization AS organization
WHERE role.tenant_id = organization.id
  AND organization.slug = 'horizon-realty'
  AND role.name = 'Admin';

COMMIT;
