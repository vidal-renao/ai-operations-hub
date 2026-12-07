-- =============================================================================
-- hub_012 — T-1052 / ADR-006: real authentication data model (Auth.js + Entra ID)
-- =============================================================================
-- Reconciliation migration. The objects below ALREADY EXIST in the live project
-- (focgfmhgfmhmcbywwsej, observed 2026-12-06). This file versions them so a fresh
-- database reproduces the live structure. It is idempotent: on the live project it
-- changes nothing.
--
-- Not included here, on purpose:
--   * GRANT to `authenticated` on hub.session / hub.account. Live has them; they are
--     not needed (both tables are service-only). Revoke is hub_022, pending approval.
--
-- Provenance:
--   * hub."user".auth_user_id and its unique index were added by a Supabase Auth link
--     (commit 816e484, file hub_013_supabase_auth_identity). They are re-declared here
--     only so this file reproduces the live structure. Keep-or-drop is a CTO decision
--     (docs/plans/T-1053-auth-plan.md §7).
--
-- Reproducibility limits:
--   * This file needs hub."user" and the earlier migrations. The timestamped history
--     (hub_013..hub_019) lives on origin/feat/production-completion-20260922 and is not
--     in this branch. A database built from supabase/migrations/ alone does NOT work.
--     Reproduce from supabase/baseline/hub_structure.sql instead.
--   * Filename: not in Supabase's <timestamp>_name.sql format. This file must never be
--     pushed with `supabase db push`.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- hub."user": provider identity columns (ADR-006 §1: extension, not a new table)
-- -----------------------------------------------------------------------------
ALTER TABLE hub."user" ADD COLUMN IF NOT EXISTS provider text;
ALTER TABLE hub."user" ADD COLUMN IF NOT EXISTS provider_account_id text;
ALTER TABLE hub."user" ADD COLUMN IF NOT EXISTS auth_user_id uuid;

-- Partial unique: one local user per (provider, provider subject). Partial because
-- legacy rows have no provider yet.
CREATE UNIQUE INDEX IF NOT EXISTS user_provider_account_key
  ON hub."user" (provider, provider_account_id)
  WHERE provider IS NOT NULL AND provider_account_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS hub_user_auth_user_id_uniq
  ON hub."user" (auth_user_id)
  WHERE auth_user_id IS NOT NULL;

-- -----------------------------------------------------------------------------
-- hub.account: Auth.js OAuth account link (global, not @tenant)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS hub.account (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  user_id uuid NOT NULL,
  type text NOT NULL,
  provider text NOT NULL,
  provider_account_id text NOT NULL,
  refresh_token text,
  access_token text,
  expires_at integer,
  token_type text,
  scope text,
  id_token text,
  session_state text,
  CONSTRAINT account_pkey PRIMARY KEY (id),
  CONSTRAINT account_provider_provider_account_id_key UNIQUE (provider, provider_account_id),
  CONSTRAINT account_user_id_fkey FOREIGN KEY (user_id) REFERENCES hub."user"(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS account_user_idx ON hub.account (user_id);

ALTER TABLE hub.account ENABLE ROW LEVEL SECURITY;
ALTER TABLE hub.account FORCE ROW LEVEL SECURITY;

-- Service-only: no tenant data. Denied for every role without BYPASSRLS (the app's
-- DATABASE_URL role has BYPASSRLS, so server-side adapter queries are not blocked).
DROP POLICY IF EXISTS service_role_only ON hub.account;
CREATE POLICY service_role_only ON hub.account AS PERMISSIVE FOR ALL TO public USING (false);

-- -----------------------------------------------------------------------------
-- hub.session: Auth.js persisted sessions (global, not @tenant; ADR-006 §4)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS hub.session (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  user_id uuid NOT NULL,
  session_token text NOT NULL,
  expires_at timestamp with time zone NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT session_pkey PRIMARY KEY (id),
  CONSTRAINT session_session_token_key UNIQUE (session_token),
  CONSTRAINT session_user_id_fkey FOREIGN KEY (user_id) REFERENCES hub."user"(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS session_user_idx ON hub.session (user_id);

ALTER TABLE hub.session ENABLE ROW LEVEL SECURITY;
ALTER TABLE hub.session FORCE ROW LEVEL SECURITY;

-- Service-only: sessions are not tenant data. Documented so rls-check never counts
-- this table as "missing tenant_isolation".
DROP POLICY IF EXISTS service_role_only ON hub.session;
CREATE POLICY service_role_only ON hub.session AS PERMISSIVE FOR ALL TO public USING (false);
