-- hub_020_crm_schema — specs/0010-crm.md §8 task 1 (APPROVED; OQ-003 A, OQ-004 A)
-- Tables crm_account, crm_contact, crm_deal in schema hub ONLY. @tenant: RLS ENABLE + FORCE
-- + tenant_isolation policy (specs/0003-data-model.md template). NFR-CRM-01.
-- NOT applied automatically: review, then apply via the normal migration channel.
-- Cross-tenant FK integrity (account_id/contact_id same tenant) is enforced in the
-- repository layer (task 2), per specs/0010-crm.md §2.

SET LOCAL lock_timeout = '5s';

CREATE TABLE IF NOT EXISTS hub.crm_account (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id   uuid NOT NULL REFERENCES hub.organization(id) ON DELETE CASCADE,
  name        text NOT NULL,
  industry    text,
  website     text,
  phone       text,
  notes       text,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS hub.crm_contact (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id   uuid NOT NULL REFERENCES hub.organization(id) ON DELETE CASCADE,
  first_name  text NOT NULL,
  last_name   text NOT NULL,
  email       text,
  phone       text,
  job_title   text,
  account_id  uuid REFERENCES hub.crm_account(id) ON DELETE SET NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS hub.crm_deal (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id           uuid NOT NULL REFERENCES hub.organization(id) ON DELETE CASCADE,
  title               text NOT NULL,
  account_id          uuid NOT NULL REFERENCES hub.crm_account(id) ON DELETE RESTRICT,
  contact_id          uuid REFERENCES hub.crm_contact(id) ON DELETE SET NULL,
  stage               text NOT NULL DEFAULT 'lead',
  amount              numeric(14,2) NOT NULL DEFAULT 0,
  currency            text NOT NULL,
  expected_close_date date,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT crm_deal_stage_check
    CHECK (stage IN ('lead','qualified','proposal','negotiation','won','lost')),
  CONSTRAINT crm_deal_amount_check
    CHECK (amount >= 0 AND amount <= 999999999999.99),
  CONSTRAINT crm_deal_currency_check
    CHECK (currency ~ '^[A-Z]{3}$')
);

CREATE INDEX IF NOT EXISTS crm_account_tenant_idx  ON hub.crm_account (tenant_id);
CREATE INDEX IF NOT EXISTS crm_contact_tenant_idx  ON hub.crm_contact (tenant_id);
CREATE INDEX IF NOT EXISTS crm_contact_account_idx ON hub.crm_contact (account_id);
CREATE INDEX IF NOT EXISTS crm_deal_tenant_idx     ON hub.crm_deal (tenant_id);
CREATE INDEX IF NOT EXISTS crm_deal_account_idx    ON hub.crm_deal (account_id);
CREATE INDEX IF NOT EXISTS crm_deal_contact_idx ON hub.crm_deal (contact_id) WHERE contact_id IS NOT NULL;

-- ── RLS (@tenant) ────────────────────────────────────────────────────────────
ALTER TABLE hub.crm_account ENABLE ROW LEVEL SECURITY;
ALTER TABLE hub.crm_account FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON hub.crm_account;
CREATE POLICY tenant_isolation ON hub.crm_account
  USING (tenant_id = (SELECT current_setting('app.tenant_id', true))::uuid)
  WITH CHECK (tenant_id = (SELECT current_setting('app.tenant_id', true))::uuid);

ALTER TABLE hub.crm_contact ENABLE ROW LEVEL SECURITY;
ALTER TABLE hub.crm_contact FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON hub.crm_contact;
CREATE POLICY tenant_isolation ON hub.crm_contact
  USING (tenant_id = (SELECT current_setting('app.tenant_id', true))::uuid)
  WITH CHECK (tenant_id = (SELECT current_setting('app.tenant_id', true))::uuid);

ALTER TABLE hub.crm_deal ENABLE ROW LEVEL SECURITY;
ALTER TABLE hub.crm_deal FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON hub.crm_deal;
CREATE POLICY tenant_isolation ON hub.crm_deal
  USING (tenant_id = (SELECT current_setting('app.tenant_id', true))::uuid)
  WITH CHECK (tenant_id = (SELECT current_setting('app.tenant_id', true))::uuid);

-- ── Grants ───────────────────────────────────────────────────────────────────
GRANT SELECT, INSERT, UPDATE, DELETE ON hub.crm_account, hub.crm_contact, hub.crm_deal TO authenticated;

-- ── Comments ─────────────────────────────────────────────────────────────────
COMMENT ON TABLE hub.crm_account IS 'CRM accounts (companies) per tenant. Spec 0010.';
COMMENT ON TABLE hub.crm_contact IS 'CRM contacts per tenant. PII fields: first_name, last_name, email, phone (spec 0010).';
COMMENT ON TABLE hub.crm_deal IS 'CRM deals (pipeline) per tenant. Spec 0010.';
