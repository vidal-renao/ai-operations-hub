-- hub_023_invitation — specs/0011-user-invitations.md §2 (APPROVED; OQ-021 A, OQ-023 A), plan T-0701 task 1.
-- Table hub.invitation in schema hub ONLY. @tenant: RLS ENABLE + FORCE + tenant_isolation policy.
-- NOT applied to the shared project: requires explicit owner approval. Additive only.
-- Rollback: DROP TABLE hub.invitation;  (no inbound foreign keys; accepted memberships do not depend on it)
-- An invitation is a prior authorisation, not a credential: no token column (spec 0011 OQ-022).

SET LOCAL lock_timeout = '5s';

CREATE TABLE IF NOT EXISTS hub.invitation (
  id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id            uuid NOT NULL REFERENCES hub.organization(id) ON DELETE CASCADE,
  email                text NOT NULL,
  -- NULL after the role is deleted: acceptance then fails closed (spec 0011 §5).
  role_id              uuid REFERENCES hub.role(id) ON DELETE SET NULL,
  status               text NOT NULL DEFAULT 'pending',
  -- Optional expected Entra directory (OQ-023 A). When set it must equal the token's `tid`.
  expected_entra_tid   uuid,
  invited_by           uuid REFERENCES hub."user"(id) ON DELETE SET NULL,
  accepted_by_user_id  uuid REFERENCES hub."user"(id) ON DELETE SET NULL,
  expires_at           timestamptz NOT NULL,
  created_at           timestamptz NOT NULL DEFAULT now(),
  updated_at           timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT invitation_status_check CHECK (status IN ('pending','accepted','revoked','expired')),
  CONSTRAINT invitation_email_check  CHECK (email = lower(email) AND email = btrim(email) AND length(email) BETWEEN 3 AND 254)
);

CREATE INDEX IF NOT EXISTS invitation_tenant_idx ON hub.invitation (tenant_id);
-- One pending invitation per (tenant, email).
CREATE UNIQUE INDEX IF NOT EXISTS invitation_pending_unique ON hub.invitation (tenant_id, email) WHERE status = 'pending';
-- Sign-in lookup by email across tenants (security-critical, read-only; task 4).
CREATE INDEX IF NOT EXISTS invitation_pending_email_idx ON hub.invitation (email) WHERE status = 'pending';

-- ── RLS (@tenant) ──
ALTER TABLE hub.invitation ENABLE ROW LEVEL SECURITY;
ALTER TABLE hub.invitation FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON hub.invitation;
CREATE POLICY tenant_isolation ON hub.invitation
  USING (tenant_id = (SELECT current_setting('app.tenant_id', true))::uuid)
  WITH CHECK (tenant_id = (SELECT current_setting('app.tenant_id', true))::uuid);

-- ── Grants (same as the other @tenant tables; anon gets nothing) ──
GRANT SELECT, INSERT, UPDATE, DELETE ON hub.invitation TO authenticated;

COMMENT ON TABLE hub.invitation IS 'Pending/closed invitations to join a tenant. PII: email. Spec 0011. No token: accepted by Entra sign-in with that email.';
