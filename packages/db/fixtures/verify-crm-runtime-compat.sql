-- Verify the effective unprivileged runtime role after hub_030 on isolated Pg17.
-- All synthetic rows are rolled back.
BEGIN;
INSERT INTO hub.organization(id, name, slug, industry) VALUES
  ('10000000-0000-4000-8000-000000000001', 'Compat A', 'compat-a', 'it_msp'),
  ('20000000-0000-4000-8000-000000000002', 'Compat B', 'compat-b', 'hotel');
INSERT INTO hub.crm_account(id, tenant_id, name) VALUES
  ('11000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', 'Own A'),
  ('22000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000002', 'Foreign B');

SET LOCAL ROLE hub_crm_runtime;
SELECT set_config('app.tenant_id', '10000000-0000-4000-8000-000000000001', true);
DO $test$
BEGIN
  IF (SELECT count(*) FROM hub.crm_account) <> 1 THEN
    RAISE EXCEPTION 'Runtime role did not see exactly one own account';
  END IF;
  BEGIN
    INSERT INTO hub.crm_contact(tenant_id, first_name, last_name, account_id)
    VALUES ('10000000-0000-4000-8000-000000000001', 'Cross', 'Tenant', '22000000-0000-4000-8000-000000000002');
    RAISE EXCEPTION 'Runtime accepted a cross-tenant account link';
  EXCEPTION WHEN foreign_key_violation THEN NULL;
  END;
  BEGIN
    INSERT INTO hub.crm_account(tenant_id, name)
    VALUES ('20000000-0000-4000-8000-000000000002', 'Forbidden');
    RAISE EXCEPTION 'Runtime accepted a foreign tenant write';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END
$test$;

SELECT set_config('app.tenant_id', '', true);
DO $test$
BEGIN
  IF (SELECT count(*) FROM hub.crm_account) <> 0 THEN
    RAISE EXCEPTION 'Empty runtime tenant context exposed account rows';
  END IF;
END
$test$;
RESET ROLE;
ROLLBACK;
