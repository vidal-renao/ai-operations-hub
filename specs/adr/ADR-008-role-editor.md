# ADR-008 — Role editor (T-0701b)

**Status:** Accepted (owner, 2026-12-11: OQ-027..OQ-031 → A, A, A, A, B) · **Implementation:** tasks 1–8 of `docs/plans/T-0701b-roles-plan.md` done and verified locally; **no schema migration** (uses `hub.role` as is). The CTO security review and CI/PG17 remain **Pending/Unknown** · **Extends:** ADR-007 (same privilege model: no escalation, Owner protected).

## Context
After T-0701a, members and invitations are managed in the app but roles can only be changed in the database. Changing a role's permissions affects **every member on their next request** (permissions are resolved per request), and deleting a role touches memberships and invitations. Spec: `specs/0012-role-editor.md`.

## Decisions
1. **Pure planner** (`packages/db/src/roles/plan.ts`): every rule is decided without I/O and called from the repository, never only from the UI. `planCreateRole`, `planUpdateRole`, `planDeleteRole` return an allow/deny decision with a stable `RoleDenyCode`.
2. **Owner by content, not by name:** a role holding `*` is the protected Owner role and is immutable (`owner_role_protected`). If a tenant has none, nothing is protected, and creating one with `*` is still forbidden.
3. **No escalation:** permissions can only be **added** if the actor holds them (`permissionsCover`); a role stronger than the actor cannot be edited or deleted (`role_exceeds_actor`, `permission_exceeds_actor`). Obsolete keys already in a role can be kept or removed, never added.
4. **Catalog only** (OQ-030 A): keys from `config/rbac.json` or `domain.*` wildcards of catalog domains; never `*`; no duplicates; at most 100.
5. **Self-lockout:** an editor cannot remove `platform.users.manage` from a role they themselves hold (`self_lockout`). Not applied to the demo-mode actor (not a `hub.user`).
6. **Delete blocked while in use** (OQ-028 A): members of any status or non-expired pending invitations (`role_in_use`). An empty role (no permissions) is valid; its members see "no access".
7. **Optimistic concurrency** (OQ-031 B): the client sends `version` = `updated_at::text` (microsecond precision; a JS `Date` would lose it); a mismatch yields `stale_role` and nothing is written. The UI offers a reload.
8. **Concurrency control:** a per-tenant advisory lock serialises role names (the unique index is case-sensitive, the rule is not); the role row is locked `FOR UPDATE` on edit/delete; assignment paths (`createInvitation`, `changeMember`) lock it `FOR SHARE`. **Change versus the plan:** `acceptInvitationsForSignIn` (login path) is **not modified**. It already locks the invitation row and role deletion does `SET NULL` on that same row, so they serialise; this keeps the security-critical login code untouched. The clock edge between acceptance and deletion of an about-to-expire invitation is argued, not tested (**Unknown**).
9. **API:** tRPC router `roles` (`list`, `create`, `update`, `delete`), all `permissionProcedure('platform.users.manage')`, strict Zod in/out, denials mapped to `TRPCError` with a stable reason (no tenant slug, no personal data). **UI:** section inside `admin/users` (`components/admin/roles-editor.tsx`): per-domain permission picker, confirmation when removing permissions from a role with members and when deleting, ES/EN. The page computes what the actor can grant and which roles are editable; the backend re-checks.
10. **Audit:** `iam.role.create|update|delete` in the same transaction; payload carries name and permission keys (added/removed), no personal data.

## Threat model (summary)
- **Privilege escalation** through roles: closed by decisions 2–3 in the planner; tested at repository, router and browser level (real sessions).
- **Lock-out of a tenant:** Owner immutable, last active Owner protected by ADR-007, self-lockout rule.
- **Cross-tenant:** RLS FORCE + explicit `tenant_id` filter; tests that fail with `USING (true)` or without the filter (`role-cross-tenant.integration.test.ts`).
- **Lost updates:** `stale_role` plus row locks.
- **Residual:** a role change takes effect for all members immediately by design; the confirmation shows the member count and removed permissions.

## Consequences
- + Tenant administrators manage roles without database access, within their own privilege.
- − The editor lives in `admin/users`; a separate `admin/roles` route is **Proposed**, not decided.
- − No role history view beyond the audit log; no role templates or inheritance (out of scope).
- Rollback: revert the commits; no data or schema change (rows in `hub.role` remain valid).

## Evidence (local, ephemeral PG16; CI/PG17 **Unknown**)
`pnpm verify` exit 0 — 68 files, 783 tests, `rls-check` OK. Planner 27 unit tests with 8 mutations detected; repository 15 integration tests with race tests; router 15 unit + 9 integration tests (real cookies, `AUTH_MODE=entra`); Playwright `roles.spec.ts` (demo, 14 tests ES/EN incl. keyboard) and `roles-permissions.spec.ts` (`AUTH_MODE=entra`, 6 tests). axe-core audit (scratchpad only) of the role editor at 1280/390 px in ES/EN: no violations of its own; shell contrast and `TABLE_WRAP` scroll focus remain (pre-existing, not part of this task). Screen-reader testing **Unknown**.
