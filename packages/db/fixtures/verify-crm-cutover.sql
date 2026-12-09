-- Synthetic verification only. Run as the local migration administrator.
BEGIN;
DO $fixture$
DECLARE
  msp uuid;
  foreign_tenant uuid;
  asset uuid;
  retained_asset uuid;
  ticket uuid;
BEGIN
  IF current_database() <> 'hub_crm_rehearsal' THEN
    RAISE EXCEPTION 'Expected disposable local CRM rehearsal';
  END IF;
  IF (SELECT count(*) FROM hub.crm_delivery_migration) <> 11 THEN
    RAISE EXCEPTION 'Expected ten structural entries and one demo conversion';
  END IF;
  SELECT id INTO STRICT msp FROM hub.organization WHERE slug = 'novatech-msp';
  SELECT id INTO STRICT foreign_tenant FROM hub.organization WHERE slug = 'grand-vista-hotel';
  INSERT INTO hub.itsm_asset (tenant_id, name) VALUES (msp, 'Disposable asset') RETURNING id INTO asset;
  INSERT INTO hub.itsm_ticket (tenant_id, title, asset_id) VALUES (msp, 'Disposable ticket', asset) RETURNING id INTO ticket;
  BEGIN
    INSERT INTO hub.itsm_ticket (tenant_id, title, asset_id) VALUES (foreign_tenant, 'Crossed reference', asset);
    RAISE EXCEPTION 'Cross-tenant asset reference succeeded';
  EXCEPTION WHEN foreign_key_violation THEN NULL;
  END;
  DELETE FROM hub.itsm_asset WHERE id = asset;
  IF NOT EXISTS (SELECT FROM hub.itsm_ticket WHERE id = ticket AND asset_id IS NULL AND ticket_number LIKE 'TICK-%') THEN
    RAISE EXCEPTION 'Ticket trigger or legacy SET NULL behavior changed';
  END IF;

  INSERT INTO hub.itsm_asset (tenant_id, name) VALUES (msp, 'Asset with maintenance') RETURNING id INTO retained_asset;
  INSERT INTO hub.msp_maintenance (tenant_id, asset_id, title, scheduled_at)
    VALUES (msp, retained_asset, 'Maintenance fixture', now());
  BEGIN
    DELETE FROM hub.itsm_asset WHERE id = retained_asset;
    RAISE EXCEPTION 'Asset with maintenance was removed';
  EXCEPTION WHEN foreign_key_violation THEN NULL;
  END;

  IF NOT has_table_privilege('hub_crm_runtime', 'hub.ai_cost_ledger', 'SELECT')
    OR NOT has_table_privilege('hub_crm_runtime', 'hub.document', 'INSERT')
    OR NOT has_table_privilege('hub_crm_runtime', 'hub.workflow', 'INSERT')
    OR NOT has_table_privilege('hub_crm_runtime', 'hub.workflow_run', 'INSERT') THEN
    RAISE EXCEPTION 'Dashboard or document runtime grants missing';
  END IF;
  IF has_table_privilege('authenticated', 'hub.crm_delivery_migration', 'SELECT')
    OR has_table_privilege('hub_crm_runtime', 'hub.crm_delivery_migration', 'SELECT')
    OR has_table_privilege('authenticated', 'hub.crm_account', 'INSERT') THEN
    RAISE EXCEPTION 'Unexpected access to migration ledger or server-only objects';
  END IF;
END
$fixture$;
ROLLBACK;
