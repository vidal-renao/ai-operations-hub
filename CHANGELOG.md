# Changelog

## 0.2.0 — 2026-12-09
- Platform shell localized ES/EN (menu, dashboard, users, assets, settings, audit); Accept-Language based.
- Responsive navigation (mobile menu with Escape-to-close and focus return) and shared page components.
- Dashboard now requires `platform.dashboard.view` (previously unchecked).
- Audit log `?page=` is capped (1000) to bound OFFSET cost.
- Footer with "© VIDAL ECOSYSTEM" and app version (from root `package.json`), also on the access gate.
- E2E: `platform.spec.ts` (locale, mobile menu, footer, audit page cap).

## 0.1.0
- Tenant isolation hardening, CRM module, CI with ephemeral Postgres (PR #2).
