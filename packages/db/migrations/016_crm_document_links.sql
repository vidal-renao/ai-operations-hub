-- Requires the inspected baseline plus 013, 014 and 015.
-- Apply only after SQL review in an isolated development database.
-- Runtime role grants are configured separately after inspecting actual roles.
BEGIN;

ALTER TABLE hub.document
  ADD CONSTRAINT document_id_tenant_unique UNIQUE (id, tenant_id);

CREATE TABLE hub.crm_document_link (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES hub.organization(id) ON DELETE CASCADE,
  document_id uuid NOT NULL,
  account_id uuid,
  contact_id uuid,
  created_by text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT crm_document_link_one_target_check CHECK (num_nonnulls(account_id, contact_id) = 1),
  CONSTRAINT crm_document_link_document_tenant_fk FOREIGN KEY (document_id, tenant_id)
    REFERENCES hub.document(id, tenant_id) ON DELETE CASCADE,
  CONSTRAINT crm_document_link_account_tenant_fk FOREIGN KEY (account_id, tenant_id)
    REFERENCES hub.crm_account(id, tenant_id) ON DELETE RESTRICT,
  CONSTRAINT crm_document_link_contact_tenant_fk FOREIGN KEY (contact_id, tenant_id)
    REFERENCES hub.crm_contact(id, tenant_id) ON DELETE RESTRICT,
  CONSTRAINT crm_document_link_account_unique UNIQUE (tenant_id, document_id, account_id),
  CONSTRAINT crm_document_link_contact_unique UNIQUE (tenant_id, document_id, contact_id)
);

CREATE INDEX crm_document_link_tenant_account_idx
  ON hub.crm_document_link (tenant_id, account_id, created_at, id);
CREATE INDEX crm_document_link_tenant_contact_idx
  ON hub.crm_document_link (tenant_id, contact_id, created_at, id);

ALTER TABLE hub.crm_document_link ENABLE ROW LEVEL SECURITY;
ALTER TABLE hub.crm_document_link FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON hub.crm_document_link
  USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

COMMIT;
