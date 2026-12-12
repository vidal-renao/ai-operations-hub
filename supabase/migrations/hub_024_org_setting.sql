-- hub_024_org_setting — specs/0015-org-settings.md (APPROVED; OQ-035..038 A), plan T-0702a task 1.
-- Table hub.org_setting in schema hub ONLY. @tenant: RLS ENABLE + FORCE + tenant_isolation policy.
-- One row per tenant; no row = defaults applied at read time (14 days, 100 pending).
-- NOT applied to the shared project: requires explicit owner approval. Additive only.
-- Rollback: DROP TABLE hub.org_setting;  (no inbound foreign keys)

SET LOCAL lock_timeout = '5s';

CREATE TABLE IF NOT EXISTS hub.org_setting (
  tenant_id               uuid PRIMARY KEY REFERENCES hub.organization(id) ON DELETE CASCADE,
  invitation_ttl_days     smallint NOT NULL DEFAULT 14,
  invitation_max_pending  smallint NOT NULL DEFAULT 100,
  updated_by              uuid REFERENCES hub."user"(id) ON DELETE SET NULL,
  created_at              timestamptz NOT NULL DEFAULT now(),
  updated_at              timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT org_setting_ttl_check     CHECK (invitation_ttl_days BETWEEN 1 AND 30),
  CONSTRAINT org_setting_pending_check CHECK (invitation_max_pending BETWEEN 1 AND 500)
);

-- ── RLS (@tenant) ──
ALTER TABLE hub.org_setting ENABLE ROW LEVEL SECURITY;
ALTER TABLE hub.org_setting FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON hub.org_setting;
CREATE POLICY tenant_isolation ON hub.org_setting
  USING (tenant_id = (SELECT current_setting('app.tenant_id', true))::uuid)
  WITH CHECK (tenant_id = (SELECT current_setting('app.tenant_id', true))::uuid);

GRANT SELECT, INSERT, UPDATE, DELETE ON hub.org_setting TO authenticated;

COMMENT ON TABLE hub.org_setting IS 'Per-tenant editable settings (invitation policy). No personal data. Spec 0015.';
