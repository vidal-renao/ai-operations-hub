# 0022 — Onboarding concurrency and single-provisioning guard

**Status:** APPROVED · **Owner:** CTO / Principal Engineer · **Date:** 2026-09-23

## Goal

Prevent duplicate organizations when a newly verified user submits onboarding concurrently (double
click, retry, multi-tab or replay).

## Contract

`createOrganizationForUser()` must enforce the "no existing active membership" precondition inside
the same transaction that creates the organization.

- Acquire a transaction-scoped advisory lock keyed by the authenticated Hub user id.
- Re-check active membership while holding the lock.
- If any active membership exists, abort before creating an organization and return a stable conflict
  condition to the HTTP boundary.
- Organization, owner role, membership, locale update and `organization.create` audit remain one
  atomic transaction.

The pre-request session check remains a UX optimization only; it is not the concurrency boundary.

## Acceptance

- Two concurrent onboarding submissions for the same user cannot create two organizations.
- The losing/replayed request returns HTTP 409.
- Existing multi-organization membership support is unchanged; only self-service first-workspace
  provisioning is single-shot.
- No client-controlled tenant identifier becomes authority.
