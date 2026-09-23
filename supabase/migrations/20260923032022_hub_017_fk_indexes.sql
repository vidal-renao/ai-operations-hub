-- 017_hub_fk_indexes
-- Advisor-driven indexes for hub foreign-key access paths only.
CREATE INDEX IF NOT EXISTS idx_document_source_id ON hub.document(source_id) WHERE source_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_itsm_comment_tenant_id ON hub.itsm_comment(tenant_id);
CREATE INDEX IF NOT EXISTS idx_itsm_ticket_asset_id ON hub.itsm_ticket(asset_id) WHERE asset_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_membership_role_id ON hub.membership(role_id) WHERE role_id IS NOT NULL;
