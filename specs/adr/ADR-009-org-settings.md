# ADR-009 — Organisation settings: company name and invitation policy (T-0702a)

**Status:** Accepted (owner, 2026-12-12: OQ-035..OQ-038 → A, A, A, A) · **Implementation:** tasks 1–7 of `docs/plans/T-0702a-org-settings-plan.md` done and verified locally. **Migration `hub_024` was applied to the shared Supabase project on 2026-12-12** (explicit owner approval; verified RLS ENABLE+FORCE, policy `tenant_isolation`, grants only to `authenticated`, empty table); code is not deployed yet. CTO security review and CI/PG17 remain **Pending/Unknown** · **Extends:** ADR-007 (invitations), ADR-008 (same privilege/concurrency patterns). Spec: `specs/0015-org-settings.md`.

## Context
`admin/settings` was read-only. Tenant administrators needed to rename the company and to set the invitation validity and the pending-invitation cap (closes OQ-026 C) without database access. `hub.organization` is a platform table with no settings columns.

## Decisions
1. **New `@tenant` table `hub.org_setting`** (`hub_024`): `tenant_id` PK → `organization` (CASCADE), `invitation_ttl_days` (1..30, default 14), `invitation_max_pending` (1..500, default 100), `updated_by` (SET NULL), timestamps. RLS ENABLE + FORCE, policy `tenant_isolation`, listed in `rls-check`. No row means defaults; reading never writes.
2. **Name stays in `hub.organization.name`** (single source). `slug`, `region`, `plan`, `status`, `industry`, `active_modules` remain immutable from this screen; the input schemas are strict and reject them.
3. **Pure planner** (`packages/db/src/settings/plan.ts`): `planUpdateOrgName` needs `platform.admin`; `planUpdateInvitationPolicy` needs **both** `platform.admin` and `platform.users.manage` (the policy governs who can be invited). Codes: `stale_settings`, `unchanged`, plus permission denials. Lowering the cap below the current pending count is allowed (it only blocks new invitations).
4. **Optimistic concurrency:** name uses `expectedName`; policy uses `version = updated_at::text` (`'none'` when no row). Mismatch → `stale_settings`, nothing written. The organisation row is locked `FOR UPDATE` per edit to serialise first-time inserts; a deterministic gated race test proves it.
5. **Invitations use the policy:** `createInvitation` reads the saved policy; an explicit option still wins. A new TTL applies only to **new** invitations. The per-minute rate limit stays fixed at 10.
6. **API:** router `settings` (`get`, `updateName`, `updateInvitationPolicy`), `permissionProcedure('platform.admin')`, strict Zod, `SettingsDeniedError` mapped to `TRPCError`. **UI:** `components/admin/settings-editor.tsx`; an Admin without `users.manage` sees the policy read-only. Success text lives in the parent so it survives the form remount after `router.refresh()` (found by the E2E).
7. **Audit:** `iam.org.update` and `iam.org.invitation_policy` in the same transaction (from/to values, no personal data).

## Threat model (summary)
- **Cross-tenant:** RLS FORCE + explicit `tenant_id` filter; tests fail with `USING (true)`.
- **Privilege:** policy needs the double permission, enforced in the planner and re-checked in the router test with real sessions.
- **Lost updates / first-write race:** `stale_settings` + org row lock.
- **Residual:** a very high cap/long TTL widens the window for unaccepted invitations; bounded by the CHECK ranges.

## Consequences
- **Deploy order:** the migration precedes the code, so this is satisfied in the shared project; deploying remains **Pending** (needs authorisation). Without `hub_024` `admin/settings` would fail (query on `hub.org_setting`).
- − Whether Vercel caches the org name in the shell is **Unknown**.
- Rollback: revert commits; `DROP TABLE hub.org_setting` (defaults return).

## Evidence (local, ephemeral PG16; CI/PG17 **Unknown**)
`pnpm verify` exit 0 — 74 files, 850 tests (1 skipped), `rls-check` OK. Planner 27 tests (5 mutations detected); repository 12 integration tests (no row lock and `USING (true)` mutations detected); router 6 integration tests (wrong-permission mutation detected); Playwright `settings.spec.ts` (demo ES/EN, 8) and `settings-permissions.spec.ts` (`AUTH_MODE=entra`, 4); regression `platform`, `roles`, `invitations`, `documents` specs 46 passed; axe-core (scratchpad only) on `admin/settings`, ES/EN, 1280/390, initial and error states: 0 violations. Screen-reader testing **Unknown**.
