# 0010 — Production Completion Mission

**Status:** APPROVED · **Owner:** CTO / Principal Engineer · **Date:** 2026-09-22

## Goal

Complete AI Operations Hub as a production-ready, multi-tenant, multi-industry SaaS without
forking by industry. This spec is additive to 0001-0009 and resolves the September 2026 product
requirements: email/password registration, ES/DE/EN UI, self-serve onboarding, and closing the
remaining M6.5/M7/M8 work.

## Non-negotiable constraints

- SDD remains the source of truth: spec → plan → tasks → implementation → verify.
- All project-owned database objects remain in PostgreSQL schema `hub`; never create product
  tables in `public`.
- Tenant access is derived server-side from authenticated identity → `hub.membership` →
  `hub.role`; client-provided slugs/headers are never authority.
- Every tenant-scoped table uses ENABLE + FORCE RLS with deny-by-default tenant isolation.
- Every mutation is audited in the same transaction as the state change where practical.
- Industry variation remains configuration-driven. No feature code branches on industry.
- The AI provider boundary remains `@hub/ai`; no feature imports a provider SDK directly.

## Authentication requirement

The customer-facing baseline authentication is **Supabase Auth email/password**:

- sign up with email + password;
- email verification;
- sign in / sign out;
- forgot-password / reset-password;
- secure HttpOnly session cookies;
- refresh-token rotation;
- authenticated server-side identity resolution;
- organization membership enforcement;
- optional enterprise SSO remains an additive capability, not a prerequisite for customer login.

ADR-007 supersedes ADR-006 where they conflict.

## Onboarding

After first verified sign-in, a user with no membership is taken through:

1. profile confirmation;
2. organization creation;
3. industry-template selection;
4. default module activation from `config/industry.templates.json`;
5. locale selection;
6. owner role + membership creation;
7. first workspace entry.

No tenant is provisioned from client-controlled identifiers alone.

## Internationalization

Launch locales are now **English, Spanish, German**. All user-facing application chrome and all
completed v1 flows must use the localization layer. Locale preference is persisted on
`hub.user.locale`; request/browser language is the fallback before a preference exists.

ADR-008 records the i18n extension.

## v1 completion interpretation

The detailed v1 acceptance contract remains 0001 §6. ITSM is the reference fully implemented
business module. Other marketplace modules may remain configuration-only until they have an
approved module-specific functional spec; they must not present broken routes. A module without
an approved domain contract may expose a truthful disabled/scaffold state, but must not claim CRUD
or integration capability that does not exist.

This avoids inventing domain models for Finance/ERP/Hotel/Legal/etc. while preserving the
multi-industry platform architecture.

## Remaining production work

### P0
- Replace demo access authorization with real customer auth.
- Reject cross-tenant requests before any tenant query.
- Remove `demo-user` and wildcard session permissions from runtime.
- Add auth/session tests and cross-tenant membership tests.

### P1
- Self-serve onboarding.
- Users/roles/permissions administration.
- Company/branding/security settings.
- API keys + external API contract.
- Integration connection framework.
- Billing integration shell with verified Stripe webhook contract (live activation requires keys).

### P2
- Complete ES/DE/EN localization.
- Mobile/tablet navigation.
- WCAG 2.2 AA pass.
- Performance/load checks and production observability review.

## Definition of done

A production-complete item requires: implementation, authorization, validation, tenant isolation,
error/loading/empty states, localization, tests, auditability, build/CI evidence, and production
smoke evidence where credentials permit.

## Delivery evidence (2026-09-23)

- Responsive tenant navigation is permission-derived on desktop and mobile (`4d2340c`, polished in `b8bd99c`).
- Completed public/auth, tenant administration, dashboard, marketplace, ITSM, search and resilience surfaces use the EN/ES/DE catalogs; the request locale now drives the document `lang` attribute (`b8bd99c`).
- The authenticated WCAG audit, authenticated dashboard/search load test and final production acceptance run remain open because they require a verified test account and an approved load-test window.

- Tenant administration now includes real users/roles, organization settings, hashed scoped API keys, REST v1/OpenAPI and truthful integration state.
- The API-key bootstrap path no longer performs an unrestricted tenant-table read; hash/status/expiry validation and last-used update are isolated in `hub.authenticate_api_key()`, with PUBLIC execution revoked.
- Supabase performance advisor now reports no non-unused-index findings for the `hub` schema after rewriting tenant policies to init-plan-safe `SELECT current_setting(...)` predicates.
- A repeatable authenticated load harness records NFR p95 evidence without claiming success when credentials are unavailable.
- A tenant-scoped 30-day AI cost/model observability dashboard and W3C `traceparent` propagation are implemented. Full OTLP export remains open.
