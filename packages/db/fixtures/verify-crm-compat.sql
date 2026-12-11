-- Synthetic acceptance test for hub_023_crm_compat_existing.sql on an isolated Pg17 copy.
-- All writes are rolled back. Run with psql -v ON_ERROR_STOP=1.
BEGIN;
INSERT INTO hub.organization(id, name, slug, industry) VALUES
  ('10000000-0000-4000-8000-000000000001', 'Compat A', 'compat-a', 'it_msp'),
  ('20000000-0000-4000-8000-000000000002', 'Compat B', 'compat-b', 'hotel');
INSERT INTO hub.crm_account(id, tenant_id, name) VALUES
  ('11000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', 'Legacy A'),
  ('22000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000002', 'Foreign B'),
  ('33000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000001', 'Contact only');

-- Old SHA supplies separate names and no derived name. New SHA supplies both.
INSERT INTO hub.crm_contact(id, tenant_id, first_name, last_name, account_id)
VALUES ('12000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', 'Ada', 'Lovelace', '11000000-0000-4000-8000-000000000001');
INSERT INTO hub.crm_contact(id, tenant_id, first_name, last_name, name, account_id)
VALUES ('13000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', 'Grace', 'Hopper', 'Incorrect', '33000000-0000-4000-8000-000000000003');
DO $test$
BEGIN
  IF (SELECT name FROM hub.crm_contact WHERE id = '12000000-0000-4000-8000-000000000001') <> 'Ada Lovelace'
    OR (SELECT name FROM hub.crm_contact WHERE id = '13000000-0000-4000-8000-000000000001') <> 'Grace Hopper' THEN
    RAISE EXCEPTION 'Contact name bridge failed on insert';
  END IF;
END
$test$;
UPDATE hub.crm_contact SET last_name = 'Byron' WHERE id = '12000000-0000-4000-8000-000000000001';
DO $test$
BEGIN
  IF (SELECT name FROM hub.crm_contact WHERE id = '12000000-0000-4000-8000-000000000001') <> 'Ada Byron' THEN
    RAISE EXCEPTION 'Contact name bridge failed on legacy update';
  END IF;
END
$test$;

-- A contact-only company can still be deleted: both FKs set account_id null.
DELETE FROM hub.crm_account WHERE id = '33000000-0000-4000-8000-000000000003';
DO $test$
BEGIN
  IF (SELECT account_id FROM hub.crm_contact WHERE id = '13000000-0000-4000-8000-000000000001') IS NOT NULL THEN
    RAISE EXCEPTION 'Legacy contact unlink failed';
  END IF;
END
$test$;

INSERT INTO hub.crm_deal(id, tenant_id, title, account_id, contact_id, stage, amount, currency, notes)
VALUES ('14000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001',
  'Compatibility opportunity', '11000000-0000-4000-8000-000000000001',
  '12000000-0000-4000-8000-000000000001', 'proposal', 25.00, 'CHF', 'Kept for both readers');

DO $test$
BEGIN
  BEGIN
    INSERT INTO hub.crm_contact(tenant_id, first_name, last_name, account_id)
    VALUES ('10000000-0000-4000-8000-000000000001', 'Cross', 'Tenant', '22000000-0000-4000-8000-000000000002');
    RAISE EXCEPTION 'Cross-tenant contact link was accepted';
  EXCEPTION WHEN foreign_key_violation THEN NULL;
  END;
  BEGIN
    INSERT INTO hub.crm_deal(tenant_id, title, account_id, currency)
    VALUES ('10000000-0000-4000-8000-000000000001', 'Cross', '22000000-0000-4000-8000-000000000002', 'CHF');
    RAISE EXCEPTION 'Cross-tenant opportunity link was accepted';
  EXCEPTION WHEN foreign_key_violation THEN NULL;
  END;
END
$test$;

-- Deleting a contact referenced by an opportunity still clears contact_id.
DELETE FROM hub.crm_contact WHERE id = '12000000-0000-4000-8000-000000000001';
DO $test$
BEGIN
  IF (SELECT contact_id FROM hub.crm_deal WHERE id = '14000000-0000-4000-8000-000000000001') IS NOT NULL THEN
    RAISE EXCEPTION 'Legacy opportunity contact unlink failed';
  END IF;
END
$test$;

ROLLBACK;
