-- ADR-007: Supabase Auth identity link for AI Operations Hub.
-- Project-owned objects remain in schema hub; no public tables are created.
ALTER TABLE hub."user"
  ADD COLUMN IF NOT EXISTS auth_user_id uuid;

CREATE UNIQUE INDEX IF NOT EXISTS hub_user_auth_user_id_uniq
  ON hub."user"(auth_user_id)
  WHERE auth_user_id IS NOT NULL;

COMMENT ON COLUMN hub."user".auth_user_id IS
  'Supabase Auth auth.users.id. Nullable for legacy/seeded users until linked. ADR-007.';
