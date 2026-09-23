-- 016_itsm_reference_completion
ALTER TABLE hub.itsm_ticket
  ADD COLUMN IF NOT EXISTS sla_due_at timestamptz,
  ADD COLUMN IF NOT EXISTS sla_breached_at timestamptz,
  ADD COLUMN IF NOT EXISTS client_id text,
  ADD COLUMN IF NOT EXISTS source text NOT NULL DEFAULT 'portal';

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='itsm_ticket_source_check' AND conrelid='hub.itsm_ticket'::regclass) THEN
    ALTER TABLE hub.itsm_ticket ADD CONSTRAINT itsm_ticket_source_check CHECK (source IN ('portal','email','api','workflow'));
  END IF;
END $$;

ALTER TABLE hub.itsm_asset
  ADD COLUMN IF NOT EXISTS client_id text,
  ADD COLUMN IF NOT EXISTS attributes jsonb NOT NULL DEFAULT '{}'::jsonb;

CREATE INDEX IF NOT EXISTS idx_itsm_ticket_tenant_sla_due ON hub.itsm_ticket(tenant_id, sla_due_at)
  WHERE sla_due_at IS NOT NULL AND sla_breached_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_itsm_ticket_tenant_client ON hub.itsm_ticket(tenant_id, client_id) WHERE client_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_itsm_asset_tenant_client ON hub.itsm_asset(tenant_id, client_id) WHERE client_id IS NOT NULL;
