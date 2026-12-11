-- Requires migration 014 and the existing hub.organization schema.
-- Opportunities are initial records until the owner defines a commercial pipeline.
-- A task's due_at is visible in the application. No external alerts are scheduled.
BEGIN;

ALTER TABLE hub.crm_contact
  ADD CONSTRAINT crm_contact_id_tenant_unique UNIQUE (id, tenant_id);

CREATE TABLE hub.crm_deal (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES hub.organization(id) ON DELETE CASCADE,
  title text NOT NULL,
  notes text,
  account_id uuid,
  contact_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT crm_deal_id_tenant_unique UNIQUE (id, tenant_id),
  CONSTRAINT crm_deal_account_tenant_fk FOREIGN KEY (account_id, tenant_id)
    REFERENCES hub.crm_account(id, tenant_id) ON DELETE RESTRICT,
  CONSTRAINT crm_deal_contact_tenant_fk FOREIGN KEY (contact_id, tenant_id)
    REFERENCES hub.crm_contact(id, tenant_id) ON DELETE RESTRICT
);

CREATE TABLE hub.crm_task (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES hub.organization(id) ON DELETE CASCADE,
  title text NOT NULL,
  notes text,
  due_at timestamptz,
  completed boolean NOT NULL DEFAULT false,
  deal_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT crm_task_deal_tenant_fk FOREIGN KEY (deal_id, tenant_id)
    REFERENCES hub.crm_deal(id, tenant_id) ON DELETE RESTRICT
);

CREATE INDEX crm_deal_tenant_created_idx ON hub.crm_deal (tenant_id, created_at, id);
CREATE INDEX crm_task_tenant_created_idx ON hub.crm_task (tenant_id, created_at, id);
CREATE INDEX crm_task_tenant_due_idx ON hub.crm_task (tenant_id, due_at);

ALTER TABLE hub.crm_deal ENABLE ROW LEVEL SECURITY;
ALTER TABLE hub.crm_deal FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON hub.crm_deal
  USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

ALTER TABLE hub.crm_task ENABLE ROW LEVEL SECURITY;
ALTER TABLE hub.crm_task FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON hub.crm_task
  USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

-- Runtime table grants depend on the inspected application's role and are configured separately.
COMMIT;
