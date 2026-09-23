# 0016 — Scaffold route authorization

**Status:** APPROVED · **Owner:** CTO / Principal Engineer · **Date:** 2026-09-23

## Goal

Keep configuration-only module destinations truthful without allowing direct URLs to bypass the
same module-activation and permission rules used by dynamic navigation.

## Contract

A catch-all scaffold route may render only when all of the following are true:

1. the requested href exactly matches a declared manifest navigation entry;
2. the manifest is the platform manifest or its module is active for the selected tenant;
3. the authenticated caller has the entry's declared `requiredPermission`.

Otherwise the route resolves as not-found/forbidden through the existing authorization seam.

This check is server-side. The tenant slug is a selector only; membership and permission authority
come from `getSession({ tenantSlug })`.

## Acceptance

- Manually navigating to an inactive module scaffold does not expose the scaffold.
- A member lacking the nav entry permission cannot render it by typing the URL.
- Active + permitted configuration-only routes continue to show the localized truthful scaffold.
- Real routes are unaffected by Next.js route precedence.
