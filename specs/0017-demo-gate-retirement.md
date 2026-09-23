# 0017 — Demo gate retirement and browser mutation CSRF hardening

**Status:** APPROVED · **Owner:** CTO / Principal Engineer · **Date:** 2026-09-23

## Goal

Remove the obsolete pre-auth demo access gate after ADR-007 Supabase Auth cutover and extend the
same-origin browser mutation guard to authenticated form/preferences mutations that can change
tenant or user state.

## Decisions

- Delete the legacy `/gate` page, `/api/gate` endpoint and gate-token helper/tests.
- `ACCESS_KEY` is no longer part of the runtime security model.
- Onboarding organization creation and locale preference mutation must reject cross-origin browser
  submissions before performing any database mutation.
- Supabase Auth + server-side membership/role resolution remains the only application access model.

## Acceptance

- No production route or helper can mint or consume a demo gate cookie.
- Cross-origin onboarding and locale changes return 403 with no state change.
- Same-origin onboarding and locale flows remain functional.
- `pnpm verify` and the production Next.js build remain green.
