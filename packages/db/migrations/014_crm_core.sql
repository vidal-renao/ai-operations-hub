-- Requires the existing hub.organization schema and an inspected development database.
-- Apply only after SQL review. No grants are assumed for runtime roles here.
BEGIN;

CREATE TABLE hub.crm_account (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES hub.organization(id) ON DELETE CASCADE,
  name text NOT NULL,
  email text,
  phone text,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT crm_account_id_tenant_unique UNIQUE (id, tenant_id)
);

CREATE TABLE hub.crm_contact (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES hub.organization(id) ON DELETE CASCADE,
  name text NOT NULL,
  email text,
  phone text,
  notes text,
  account_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT crm_contact_account_tenant_fk FOREIGN KEY (account_id, tenant_id)
    REFERENCES hub.crm_account(id, tenant_id) ON DELETE RESTRICT
);

CREATE INDEX crm_account_tenant_created_idx ON hub.crm_account (tenant_id, created_at, id);
CREATE INDEX crm_contact_tenant_created_idx ON hub.crm_contact (tenant_id, created_at, id);
CREATE INDEX crm_contact_tenant_account_idx ON hub.crm_contact (tenant_id, account_id);

ALTER TABLE hub.crm_account ENABLE ROW LEVEL SECURITY;
ALTER TABLE hub.crm_account FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON hub.crm_account
  USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

ALTER TABLE hub.crm_contact ENABLE ROW LEVEL SECURITY;
ALTER TABLE hub.crm_contact FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON hub.crm_contact
  USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

-- Configure explicit table grants for the inspected application role separately.
-- The application role must remain subject to RLS in its normal connection.
COMMIT;
