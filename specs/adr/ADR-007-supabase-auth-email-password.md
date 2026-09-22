# ADR-007 — Supabase Auth email/password as baseline customer identity

**Status:** ACCEPTED · **Date:** 2026-09-22
**Supersedes:** ADR-006 where it requires Entra ID as the only login path.

## Context

The product now requires self-serve registration with email/password. The shared Supabase project
already provides managed Auth and the application already uses Supabase PostgreSQL. The existing
`hub.user`, `hub.membership`, and `hub.role` model remains the authorization source of truth.

## Decision

Use Supabase Auth for password custody and email verification. The web application communicates
with the Supabase Auth API server-side; credentials are never stored in `hub.*`.

Session tokens are kept in Secure, HttpOnly, SameSite=Lax cookies. The server validates the access
token against Supabase Auth, refreshes with the refresh token when required, maps
`auth.users.id` to `hub.user.auth_user_id`, then resolves membership and role server-side.

Enterprise OIDC/SAML can be added later as another Supabase Auth identity-provider path without
changing the tenant authorization model.

## Security consequences

- No password hashes or plaintext passwords exist in project tables.
- A URL/header tenant slug is only a selector; membership is checked before data access.
- Access/refresh tokens are never exposed to browser JavaScript or logs.
- The demo `ACCESS_KEY` gate is removed after verified auth cutover.
- Leaked-password protection must be enabled in Supabase Auth before public launch; if the
  management setting cannot be changed programmatically, it is a launch blocker documented as
  external configuration.

## Data model change

Add nullable unique `hub.user.auth_user_id uuid`, referencing the Supabase Auth identity by value
without a cross-schema FK. Backfill is performed only for verified matching users; no guessed
identity mapping.

The existing `hub.account` / `hub.session` tables from ADR-006 are retained for one release for
safe rollback, but no new runtime writes use them.
