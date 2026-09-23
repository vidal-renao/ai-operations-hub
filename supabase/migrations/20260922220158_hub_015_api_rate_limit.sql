-- 015_api_rate_limit
CREATE TABLE IF NOT EXISTS hub.api_rate_limit (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES hub.organization(id) ON DELETE CASCADE,
  api_key_id uuid NOT NULL REFERENCES hub.api_key(id) ON DELETE CASCADE,
  window_start timestamptz NOT NULL,
  request_count integer NOT NULL DEFAULT 0 CHECK (request_count >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (api_key_id, window_start)
);
CREATE INDEX IF NOT EXISTS idx_api_rate_limit_tenant_window ON hub.api_rate_limit(tenant_id, window_start DESC);
ALTER TABLE hub.api_rate_limit ENABLE ROW LEVEL SECURITY;
ALTER TABLE hub.api_rate_limit FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON hub.api_rate_limit;
CREATE POLICY tenant_isolation ON hub.api_rate_limit
  USING (tenant_id = current_setting('app.tenant_id')::uuid)
  WITH CHECK (tenant_id = current_setting('app.tenant_id')::uuid);
