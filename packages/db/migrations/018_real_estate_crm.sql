-- Requires CRM contacts from migration 014/015. Review on a development copy first.
-- Monetary values are canonical integer strings of minor units. Currency snapshots
-- preserve historical meaning when the agency changes its setting. No conversion occurs.
BEGIN;

CREATE TABLE hub.real_estate_settings (
  tenant_id uuid PRIMARY KEY REFERENCES hub.organization(id) ON DELETE CASCADE,
  currency text NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE hub.real_estate_property (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES hub.organization(id) ON DELETE CASCADE,
  title text NOT NULL,
  address text,
  property_type text,
  bedrooms integer CHECK (bedrooms IS NULL OR bedrooms >= 0),
  notes text,
  owner_contact_id uuid,
  price_minor text,
  currency text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT real_estate_property_id_tenant_unique UNIQUE (id, tenant_id),
  CONSTRAINT real_estate_property_owner_tenant_fk FOREIGN KEY (owner_contact_id, tenant_id)
    REFERENCES hub.crm_contact(id, tenant_id) ON DELETE RESTRICT,
  CONSTRAINT real_estate_property_price_check CHECK (
    (price_minor IS NULL AND currency IS NULL) OR
    (price_minor IS NOT NULL AND currency IS NOT NULL AND price_minor ~ '^(0|[1-9][0-9]{0,19})$' AND currency ~ '^[A-Z]{3}$')
  )
);
CREATE TABLE hub.real_estate_prospect (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES hub.organization(id) ON DELETE CASCADE,
  contact_id uuid NOT NULL,
  location text,
  property_type text,
  min_bedrooms integer CHECK (min_bedrooms IS NULL OR min_bedrooms >= 0),
  budget_min_minor text CHECK (budget_min_minor IS NULL OR budget_min_minor ~ '^(0|[1-9][0-9]{0,19})$'),
  budget_max_minor text CHECK (budget_max_minor IS NULL OR budget_max_minor ~ '^(0|[1-9][0-9]{0,19})$'),
  currency text,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT real_estate_prospect_contact_tenant_fk FOREIGN KEY (contact_id, tenant_id)
    REFERENCES hub.crm_contact(id, tenant_id) ON DELETE RESTRICT,
  CONSTRAINT real_estate_prospect_budget_range_check CHECK (
    budget_min_minor IS NULL OR budget_max_minor IS NULL OR budget_min_minor::numeric <= budget_max_minor::numeric
  ),
  CONSTRAINT real_estate_prospect_currency_check CHECK (
    (budget_min_minor IS NULL AND budget_max_minor IS NULL AND currency IS NULL) OR
    ((budget_min_minor IS NOT NULL OR budget_max_minor IS NOT NULL) AND currency IS NOT NULL AND currency ~ '^[A-Z]{3}$')
  )
);
CREATE TABLE hub.real_estate_visit (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES hub.organization(id) ON DELETE CASCADE,
  property_id uuid NOT NULL,
  contact_id uuid NOT NULL,
  starts_at timestamptz NOT NULL,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT real_estate_visit_property_tenant_fk FOREIGN KEY (property_id, tenant_id)
    REFERENCES hub.real_estate_property(id, tenant_id) ON DELETE RESTRICT,
  CONSTRAINT real_estate_visit_contact_tenant_fk FOREIGN KEY (contact_id, tenant_id)
    REFERENCES hub.crm_contact(id, tenant_id) ON DELETE RESTRICT
);
CREATE TABLE hub.real_estate_offer (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES hub.organization(id) ON DELETE CASCADE,
  property_id uuid NOT NULL,
  contact_id uuid NOT NULL,
  amount_minor text NOT NULL CHECK (amount_minor ~ '^(0|[1-9][0-9]{0,19})$'),
  currency text NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
  status text NOT NULL DEFAULT 'registered' CHECK (status IN ('registered', 'accepted', 'rejected')),
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT real_estate_offer_property_tenant_unique UNIQUE (id, tenant_id, property_id),
  CONSTRAINT real_estate_offer_property_tenant_fk FOREIGN KEY (property_id, tenant_id)
    REFERENCES hub.real_estate_property(id, tenant_id) ON DELETE RESTRICT,
  CONSTRAINT real_estate_offer_contact_tenant_fk FOREIGN KEY (contact_id, tenant_id)
    REFERENCES hub.crm_contact(id, tenant_id) ON DELETE RESTRICT
);
CREATE TABLE hub.real_estate_operation (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES hub.organization(id) ON DELETE CASCADE,
  property_id uuid NOT NULL,
  contact_id uuid,
  offer_id uuid,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed', 'cancelled')),
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT real_estate_operation_property_tenant_fk FOREIGN KEY (property_id, tenant_id)
    REFERENCES hub.real_estate_property(id, tenant_id) ON DELETE RESTRICT,
  CONSTRAINT real_estate_operation_contact_tenant_fk FOREIGN KEY (contact_id, tenant_id)
    REFERENCES hub.crm_contact(id, tenant_id) ON DELETE RESTRICT,
  CONSTRAINT real_estate_operation_offer_property_tenant_fk FOREIGN KEY (offer_id, tenant_id, property_id)
    REFERENCES hub.real_estate_offer(id, tenant_id, property_id) ON DELETE RESTRICT
);

CREATE INDEX real_estate_property_tenant_created_idx ON hub.real_estate_property (tenant_id, created_at, id);
CREATE INDEX real_estate_prospect_tenant_created_idx ON hub.real_estate_prospect (tenant_id, created_at, id);
CREATE INDEX real_estate_visit_tenant_date_idx ON hub.real_estate_visit (tenant_id, starts_at, id);
CREATE INDEX real_estate_offer_tenant_created_idx ON hub.real_estate_offer (tenant_id, created_at, id);
CREATE INDEX real_estate_operation_tenant_created_idx ON hub.real_estate_operation (tenant_id, created_at, id);

DO $policies$
DECLARE relation_name text;
BEGIN
  FOREACH relation_name IN ARRAY ARRAY[
    'real_estate_settings', 'real_estate_property', 'real_estate_prospect',
    'real_estate_visit', 'real_estate_offer', 'real_estate_operation'
  ] LOOP
    EXECUTE format('ALTER TABLE hub.%I ENABLE ROW LEVEL SECURITY', relation_name);
    EXECUTE format('ALTER TABLE hub.%I FORCE ROW LEVEL SECURITY', relation_name);
    EXECUTE format(
      'CREATE POLICY tenant_isolation ON hub.%I USING (tenant_id = NULLIF(current_setting(''app.tenant_id'', true), '''')::uuid) WITH CHECK (tenant_id = NULLIF(current_setting(''app.tenant_id'', true), '''')::uuid)',
      relation_name
    );
  END LOOP;
END;
$policies$;

-- Grant only the required operations to the inspected runtime role, separately.
COMMIT;
