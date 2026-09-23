# 0011 — Platform Administration, API Access, Billing and Integrations

**Status:** APPROVED · **Owner:** CTO / Principal Engineer · **Date:** 2026-09-22
**Requirements:** T-0701..T-0705, FR-PLAT-02/04, NFR-SEC-01/02/03

## Goal

Finish the platform-administration layer needed for a production SaaS without inventing
industry-domain features. This spec defines the shared capabilities every tenant can use:
members/roles, organization settings, API access, billing readiness, and integration connection
state.

## 1. Users, memberships and roles

Tenant administrators can:

- list organization memberships with user email/name, role and status;
- change a member's role;
- activate/suspend a membership;
- create/edit/delete custom roles;
- assign only permission keys present in `config/rbac.json`;
- never remove/suspend the last active Owner-equivalent membership;
- never modify another tenant.

Invitations are **not silently simulated**. Sending invitation email requires a dedicated invitation
contract and mail provider; until then admin can attach an already registered email address to the
tenant. Unknown-email invite is displayed as unavailable rather than faked.

All mutations require `platform.users.manage`, run inside `withTenant()`, and write `audit_log`
in the same transaction.

## 2. Organization settings

Organization settings use existing `hub.organization` fields for name/industry/region plus a new
tenant-scoped `hub.organization_settings` row for mutable presentation/security preferences:

- branding display name;
- support email;
- default locale (`en|es|de`);
- timezone;
- allowed email domains (optional); when non-empty, member attachment must reject registered-user emails outside the normalized allowlist;
- AI enabled switch.

Secrets never live in this table.

Mutations require `platform.admin` and are audited.

## 3. API keys and external REST

Create `hub.api_key @tenant`:

- id uuid;
- tenant_id;
- name;
- key_prefix (non-secret display identifier);
- key_hash (SHA-256 hex, unique);
- scopes text[];
- status active/revoked;
- last_used_at;
- expires_at nullable;
- created_by;
- timestamps.

Only the creation response reveals the plaintext key once. Database stores hash only.

External API v1 authenticates `Authorization: Bearer <key>`, resolves tenant from the key itself,
checks requested scope, sets tenant DB context, rate-limits conservatively, and audits write
operations. Initial stable resources are platform health and ITSM tickets because those domains
already have approved contracts.

An OpenAPI document describes only actually implemented routes.

## 4. Billing

Stripe is the approved billing provider, but price IDs and secret keys are external configuration.
The codebase must provide a truthful billing surface and integration contract:

- plan shown from `organization.plan`;
- server-only Stripe boundary;
- signed webhook endpoint once `STRIPE_WEBHOOK_SECRET` exists;
- no invented customer/price IDs;
- no plan upgrade button that pretends to complete payment without valid configuration.

Live checkout/subscription mutation is `BLOCKED_EXTERNAL` until Stripe credentials and real price
catalog are supplied.

## 5. Knowledge integrations

The connection framework uses `hub.knowledge_source`. Supported source kinds remain those already
declared by the data model. Each connector surface reports one of:

- available;
- connected;
- needs_configuration;
- error.

A connector is never labelled connected without a verified external call. OAuth client credentials
for SharePoint/OneDrive/Google Drive/Notion/Confluence are external launch configuration and may
remain `BLOCKED_EXTERNAL`.

## 6. Global search

FR-PLAT-04 v1 search covers implemented, permission-visible sources:

- ITSM ticket title/number/description;
- indexed document chunks where `docs.view` is granted.

Search is tenant scoped, capped, and returns typed result metadata. Future modules join this
contract only after their own domain specs exist.

## Security acceptance

- every new tenant table has ENABLE + FORCE RLS + tenant isolation;
- every mutation is permission checked and audited;
- API plaintext keys are never persisted or logged;
- cross-tenant key/member/setting access is rejected;
- secrets stay server-only;
- `pnpm verify` remains green and gains tests for new permission/API-key logic.
