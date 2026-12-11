-- Additive bridge from the deployed CRM contract to the sector CRM.
-- Review against a restored backup before applying to the shared project.
-- The existing columns and delete actions remain usable by the deployed SHA.
BEGIN;
SET LOCAL lock_timeout = '5s';

-- Supabase Auth identities and memberships remain single-company and tenant-safe.
CREATE UNIQUE INDEX user_supabase_identity_unique
  ON hub."user" (provider, provider_account_id) WHERE provider = 'supabase';
CREATE UNIQUE INDEX membership_single_company_user_unique ON hub.membership (user_id);
ALTER TABLE hub.role ADD CONSTRAINT role_id_tenant_unique UNIQUE (id, tenant_id);
ALTER TABLE hub.membership ADD CONSTRAINT membership_role_tenant_fk
  FOREIGN KEY (role_id, tenant_id) REFERENCES hub.role (id, tenant_id);

ALTER TABLE hub.crm_account ADD COLUMN email text;
ALTER TABLE hub.crm_account
  ADD CONSTRAINT crm_account_id_tenant_unique UNIQUE (id, tenant_id);

ALTER TABLE hub.crm_contact ADD COLUMN name text;
ALTER TABLE hub.crm_contact ADD COLUMN notes text;
UPDATE hub.crm_contact SET name = btrim(first_name || ' ' || last_name);
ALTER TABLE hub.crm_contact ALTER COLUMN name SET NOT NULL;
ALTER TABLE hub.crm_contact
  ADD CONSTRAINT crm_contact_id_tenant_unique UNIQUE (id, tenant_id);

CREATE FUNCTION hub.crm_contact_sync_name() RETURNS trigger
LANGUAGE plpgsql AS $body$
BEGIN
  NEW.name := btrim(NEW.first_name || ' ' || NEW.last_name);
  RETURN NEW;
END
$body$;
CREATE TRIGGER crm_contact_sync_name
  BEFORE INSERT OR UPDATE OF first_name, last_name, name ON hub.crm_contact
  FOR EACH ROW EXECUTE FUNCTION hub.crm_contact_sync_name();

-- Additional composite keys enforce tenant integrity without changing the
-- original SET NULL / RESTRICT behavior expected by the deployed application.
ALTER TABLE hub.crm_contact
  ADD CONSTRAINT crm_contact_account_tenant_compat_fk
  FOREIGN KEY (account_id, tenant_id) REFERENCES hub.crm_account(id, tenant_id)
  ON DELETE SET NULL (account_id);

ALTER TABLE hub.crm_deal ADD COLUMN notes text;
ALTER TABLE hub.crm_deal
  ADD CONSTRAINT crm_deal_id_tenant_unique UNIQUE (id, tenant_id),
  ADD CONSTRAINT crm_deal_account_tenant_compat_fk
    FOREIGN KEY (account_id, tenant_id) REFERENCES hub.crm_account(id, tenant_id)
    ON DELETE RESTRICT,
  ADD CONSTRAINT crm_deal_contact_tenant_compat_fk
    FOREIGN KEY (contact_id, tenant_id) REFERENCES hub.crm_contact(id, tenant_id)
    ON DELETE SET NULL (contact_id);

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
  CONSTRAINT crm_task_id_tenant_unique UNIQUE (id, tenant_id),
  CONSTRAINT crm_task_deal_tenant_fk FOREIGN KEY (deal_id, tenant_id)
    REFERENCES hub.crm_deal(id, tenant_id) ON DELETE RESTRICT
);
CREATE INDEX crm_task_tenant_created_idx ON hub.crm_task (tenant_id, created_at, id);
CREATE INDEX crm_task_tenant_due_idx ON hub.crm_task (tenant_id, due_at);

ALTER TABLE hub.crm_task ENABLE ROW LEVEL SECURITY;
ALTER TABLE hub.crm_task FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON hub.crm_task
  USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

-- Keep the existing CRM privileges for the old SHA. Runtime grants for new
-- sector tables are applied only after both connection roles are verified.
COMMIT;
