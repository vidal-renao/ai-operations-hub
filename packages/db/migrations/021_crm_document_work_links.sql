-- Extends migration 016 so the common CRM work records can link existing documents.
-- Requires 015 and 016, reviewed baseline and inspected runtime grants.
BEGIN;

ALTER TABLE hub.crm_task
  ADD CONSTRAINT crm_task_id_tenant_unique UNIQUE (id, tenant_id);

ALTER TABLE hub.crm_document_link
  ADD COLUMN deal_id uuid,
  ADD COLUMN task_id uuid,
  DROP CONSTRAINT crm_document_link_one_target_check,
  ADD CONSTRAINT crm_document_link_one_target_check
    CHECK (num_nonnulls(account_id, contact_id, deal_id, task_id) = 1),
  ADD CONSTRAINT crm_document_link_deal_tenant_fk FOREIGN KEY (deal_id, tenant_id)
    REFERENCES hub.crm_deal(id, tenant_id) ON DELETE RESTRICT,
  ADD CONSTRAINT crm_document_link_task_tenant_fk FOREIGN KEY (task_id, tenant_id)
    REFERENCES hub.crm_task(id, tenant_id) ON DELETE RESTRICT,
  ADD CONSTRAINT crm_document_link_deal_unique UNIQUE (tenant_id, document_id, deal_id),
  ADD CONSTRAINT crm_document_link_task_unique UNIQUE (tenant_id, document_id, task_id);

CREATE INDEX crm_document_link_tenant_deal_idx
  ON hub.crm_document_link (tenant_id, deal_id, created_at, id);
CREATE INDEX crm_document_link_tenant_task_idx
  ON hub.crm_document_link (tenant_id, task_id, created_at, id);

-- Existing RLS policy covers both new target columns through tenant_id.
COMMIT;
