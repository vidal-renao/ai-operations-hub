-- Requires hub.organization, migration 014 (crm_account), and inspected baseline.
-- Do not apply to the shared Supabase project before baseline/grants review.
BEGIN;

CREATE TABLE hub.msp_settings (
  tenant_id uuid PRIMARY KEY REFERENCES hub.organization(id) ON DELETE CASCADE,
  currency text NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE hub.msp_contract (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES hub.organization(id) ON DELETE CASCADE,
  account_id uuid NOT NULL,
  title text NOT NULL,
  notes text,
  starts_at timestamptz,
  renews_at timestamptz,
  sla_mode text NOT NULL CHECK (sla_mode IN ('business_hours', 'continuous', 'record_only')),
  response_low_minutes integer CHECK (response_low_minutes > 0),
  response_medium_minutes integer CHECK (response_medium_minutes > 0),
  response_high_minutes integer CHECK (response_high_minutes > 0),
  response_critical_minutes integer CHECK (response_critical_minutes > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT msp_contract_id_tenant_unique UNIQUE (id, tenant_id),
  CONSTRAINT msp_contract_account_tenant_fk FOREIGN KEY (account_id, tenant_id)
    REFERENCES hub.crm_account(id, tenant_id) ON DELETE RESTRICT
);

CREATE TABLE hub.msp_quote (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES hub.organization(id) ON DELETE CASCADE,
  account_id uuid NOT NULL,
  title text NOT NULL,
  notes text,
  currency text NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'sent', 'accepted', 'rejected')),
  pricing_mode text NOT NULL CHECK (pricing_mode IN ('lines', 'manual')),
  total_minor numeric(20,0) NOT NULL CHECK (total_minor >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT msp_quote_id_tenant_unique UNIQUE (id, tenant_id),
  CONSTRAINT msp_quote_account_tenant_fk FOREIGN KEY (account_id, tenant_id)
    REFERENCES hub.crm_account(id, tenant_id) ON DELETE RESTRICT
);

CREATE TABLE hub.msp_quote_line (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES hub.organization(id) ON DELETE CASCADE,
  quote_id uuid NOT NULL,
  position integer NOT NULL CHECK (position >= 0),
  description text NOT NULL,
  quantity numeric(18,4) NOT NULL CHECK (quantity > 0),
  unit_price_minor numeric(20,0) NOT NULL CHECK (unit_price_minor >= 0),
  line_total_minor numeric(20,0) NOT NULL CHECK (line_total_minor >= 0),
  CONSTRAINT msp_quote_line_quote_tenant_fk FOREIGN KEY (quote_id, tenant_id)
    REFERENCES hub.msp_quote(id, tenant_id) ON DELETE CASCADE,
  CONSTRAINT msp_quote_line_position_unique UNIQUE (quote_id, position)
);

CREATE INDEX msp_contract_tenant_created_idx ON hub.msp_contract (tenant_id, created_at, id);
CREATE INDEX msp_contract_tenant_renews_idx ON hub.msp_contract (tenant_id, renews_at);
CREATE INDEX msp_quote_tenant_created_idx ON hub.msp_quote (tenant_id, created_at, id);
CREATE INDEX msp_quote_line_tenant_quote_idx ON hub.msp_quote_line (tenant_id, quote_id);

ALTER TABLE hub.msp_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE hub.msp_settings FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON hub.msp_settings
  USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

ALTER TABLE hub.msp_contract ENABLE ROW LEVEL SECURITY;
ALTER TABLE hub.msp_contract FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON hub.msp_contract
  USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

ALTER TABLE hub.msp_quote ENABLE ROW LEVEL SECURITY;
ALTER TABLE hub.msp_quote FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON hub.msp_quote
  USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

ALTER TABLE hub.msp_quote_line ENABLE ROW LEVEL SECURITY;
ALTER TABLE hub.msp_quote_line FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON hub.msp_quote_line
  USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

-- Runtime grants depend on the inspected application role and are configured separately.
COMMIT;
