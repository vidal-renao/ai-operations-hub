-- 014_platform_admin_api
-- Shared platform administration tables (spec 0011). All product-owned objects stay in hub.

CREATE TABLE IF NOT EXISTS hub.organization_settings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES hub.organization(id) ON DELETE CASCADE,
  display_name text,
  support_email text,
  default_locale text NOT NULL DEFAULT 'en' CHECK (default_locale IN ('en','es','de')),
  timezone text NOT NULL DEFAULT 'UTC',
  allowed_email_domains text[] NOT NULL DEFAULT '{}',
  ai_enabled boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id)
);

CREATE TABLE IF NOT EXISTS hub.api_key (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES hub.organization(id) ON DELETE CASCADE,
  name text NOT NULL,
  key_prefix text NOT NULL,
  key_hash text NOT NULL UNIQUE,
  scopes text[] NOT NULL DEFAULT '{}',
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','revoked')),
  last_used_at timestamptz,
  expires_at timestamptz,
  created_by text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_organization_settings_tenant ON hub.organization_settings(tenant_id);
CREATE INDEX IF NOT EXISTS idx_api_key_tenant_status ON hub.api_key(tenant_id, status);
CREATE INDEX IF NOT EXISTS idx_api_key_prefix ON hub.api_key(key_prefix);

ALTER TABLE hub.organization_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE hub.organization_settings FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON hub.organization_settings;
CREATE POLICY tenant_isolation ON hub.organization_settings
  USING (tenant_id = current_setting('app.tenant_id')::uuid)
  WITH CHECK (tenant_id = current_setting('app.tenant_id')::uuid);

ALTER TABLE hub.api_key ENABLE ROW LEVEL SECURITY;
ALTER TABLE hub.api_key FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON hub.api_key;
CREATE POLICY tenant_isolation ON hub.api_key
  USING (tenant_id = current_setting('app.tenant_id')::uuid)
  WITH CHECK (tenant_id = current_setting('app.tenant_id')::uuid);

COMMENT ON TABLE hub.organization_settings IS 'Tenant platform settings; no secrets. Spec 0011.';
COMMENT ON TABLE hub.api_key IS 'Hashed tenant API keys. Plaintext key is never persisted. Spec 0011.';
