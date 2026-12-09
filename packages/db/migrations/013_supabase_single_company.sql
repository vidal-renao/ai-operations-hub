-- Delta for an existing hub schema. The original baseline migrations must be recovered.
-- Review existing duplicates and role assignments before applying in development.
-- Any conflicting data causes failure. This migration does not merge or delete rows.

BEGIN;

CREATE UNIQUE INDEX user_supabase_identity_unique
  ON hub."user" (provider, provider_account_id)
  WHERE provider = 'supabase';

CREATE UNIQUE INDEX membership_single_company_user_unique
  ON hub.membership (user_id);

ALTER TABLE hub.role
  ADD CONSTRAINT role_id_tenant_unique UNIQUE (id, tenant_id);

ALTER TABLE hub.membership
  ADD CONSTRAINT membership_role_tenant_fk
  FOREIGN KEY (role_id, tenant_id) REFERENCES hub.role (id, tenant_id);

COMMIT;
