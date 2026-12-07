-- hub_022: least privilege on service-only auth tables (ADR-006 §4, migration 012).
-- hub.session and hub.account hold provider tokens and sessions. They are service-only:
-- RLS already denies every role (service_role_only, USING false). The grant to
-- `authenticated` is unused and removed. Idempotent.
REVOKE SELECT, INSERT, UPDATE, DELETE ON hub.session FROM authenticated;
REVOKE SELECT, INSERT, UPDATE, DELETE ON hub.account FROM authenticated;
