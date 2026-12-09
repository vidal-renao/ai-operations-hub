-- Requires inspected baseline, migration 014 (crm_account), and 017 (msp_contract).
-- Existing ticket/asset relationships must satisfy the new tenant constraints;
-- mismatches abort this transaction instead of silently rewriting records.
BEGIN;

ALTER TABLE hub.itsm_asset
  ADD COLUMN account_id uuid,
  ADD CONSTRAINT itsm_asset_id_tenant_unique UNIQUE (id, tenant_id),
  ADD CONSTRAINT itsm_asset_account_tenant_fk FOREIGN KEY (account_id, tenant_id)
    REFERENCES hub.crm_account(id, tenant_id) ON DELETE RESTRICT;

CREATE INDEX itsm_asset_tenant_account_idx ON hub.itsm_asset (tenant_id, account_id);

ALTER TABLE hub.itsm_ticket
  ADD COLUMN contract_id uuid,
  ADD CONSTRAINT itsm_ticket_contract_tenant_fk FOREIGN KEY (contract_id, tenant_id)
    REFERENCES hub.msp_contract(id, tenant_id) ON DELETE RESTRICT,
  ADD CONSTRAINT itsm_ticket_asset_tenant_fk FOREIGN KEY (asset_id, tenant_id)
    REFERENCES hub.itsm_asset(id, tenant_id) ON DELETE RESTRICT;

CREATE INDEX itsm_ticket_tenant_contract_idx ON hub.itsm_ticket (tenant_id, contract_id);

-- Existing ITSM routes can change a ticket's asset. Check customer consistency
-- at the database boundary, including when an asset is reassigned later.
CREATE FUNCTION hub.msp_check_ticket_customer() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, hub AS $$
BEGIN
  -- Serialize with changes to the asset's customer assignment.
  IF NEW.asset_id IS NOT NULL THEN
    PERFORM 1 FROM hub.itsm_asset a
      WHERE a.id = NEW.asset_id AND a.tenant_id = NEW.tenant_id FOR UPDATE;
  END IF;
  IF NEW.contract_id IS NOT NULL THEN
    PERFORM 1 FROM hub.msp_contract c
      WHERE c.id = NEW.contract_id AND c.tenant_id = NEW.tenant_id FOR UPDATE;
  END IF;
  IF NEW.asset_id IS NOT NULL AND NEW.contract_id IS NOT NULL AND EXISTS (
    SELECT 1 FROM hub.itsm_asset a JOIN hub.msp_contract c
      ON c.id = NEW.contract_id AND c.tenant_id = NEW.tenant_id
    WHERE a.id = NEW.asset_id AND a.tenant_id = NEW.tenant_id
      AND a.account_id IS NOT NULL AND a.account_id <> c.account_id
  ) THEN
    RAISE EXCEPTION 'Ticket asset and contract belong to different customer accounts' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER msp_ticket_customer_check
  BEFORE INSERT OR UPDATE OF asset_id, contract_id, tenant_id ON hub.itsm_ticket
  FOR EACH ROW EXECUTE FUNCTION hub.msp_check_ticket_customer();

CREATE FUNCTION hub.msp_check_asset_customer() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, hub AS $$
BEGIN
  IF NEW.account_id IS NOT NULL AND EXISTS (
    SELECT 1 FROM hub.itsm_ticket t JOIN hub.msp_contract c
      ON c.id = t.contract_id AND c.tenant_id = t.tenant_id
    WHERE t.asset_id = NEW.id AND t.tenant_id = NEW.tenant_id
      AND c.account_id <> NEW.account_id
  ) THEN
    RAISE EXCEPTION 'Asset customer conflicts with an existing ticket contract' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER msp_asset_customer_check
  BEFORE UPDATE OF account_id, tenant_id ON hub.itsm_asset
  FOR EACH ROW EXECUTE FUNCTION hub.msp_check_asset_customer();

CREATE FUNCTION hub.msp_check_contract_customer() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, hub AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM hub.itsm_ticket t JOIN hub.itsm_asset a
      ON a.id = t.asset_id AND a.tenant_id = t.tenant_id
    WHERE t.contract_id = NEW.id AND t.tenant_id = NEW.tenant_id
      AND a.account_id IS NOT NULL AND a.account_id <> NEW.account_id
  ) THEN
    RAISE EXCEPTION 'Contract customer conflicts with an existing ticket asset' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER msp_contract_customer_check
  BEFORE UPDATE OF account_id, tenant_id ON hub.msp_contract
  FOR EACH ROW EXECUTE FUNCTION hub.msp_check_contract_customer();

REVOKE ALL ON FUNCTION hub.msp_check_ticket_customer() FROM PUBLIC;
REVOKE ALL ON FUNCTION hub.msp_check_asset_customer() FROM PUBLIC;
REVOKE ALL ON FUNCTION hub.msp_check_contract_customer() FROM PUBLIC;

CREATE TABLE hub.msp_maintenance (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES hub.organization(id) ON DELETE CASCADE,
  asset_id uuid NOT NULL,
  title text NOT NULL,
  scheduled_at timestamptz NOT NULL,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT msp_maintenance_asset_tenant_fk FOREIGN KEY (asset_id, tenant_id)
    REFERENCES hub.itsm_asset(id, tenant_id) ON DELETE RESTRICT
);

CREATE INDEX msp_maintenance_tenant_schedule_idx ON hub.msp_maintenance (tenant_id, scheduled_at, id);
CREATE INDEX msp_maintenance_tenant_asset_idx ON hub.msp_maintenance (tenant_id, asset_id);

ALTER TABLE hub.msp_maintenance ENABLE ROW LEVEL SECURITY;
ALTER TABLE hub.msp_maintenance FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON hub.msp_maintenance
  USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

-- Runtime grants depend on the inspected application role and are configured separately.
COMMIT;
