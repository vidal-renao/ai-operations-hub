# ADR-007 — User invitations and member management (T-0701a)

**Status:** Accepted (owner, 2026-12-11: OQ-021..OQ-025 → A, C, A, A, A) · **Implementation:** tasks 1–9 of `docs/plans/T-0701-invitations-plan.md` done and verified locally; the change to `decideSignIn` (task 4) **awaits the CTO security review**; migration `hub_023` was **applied** to the shared Supabase project on 2026-12-12 (explicit owner approval; verified RLS ENABLE+FORCE, policy, grants); code is not deployed yet · **Extends:** ADR-006 (does not replace OQ-018 A: sign-in still never creates users outside an invitation) · **Closes:** OQ-020 B (see decision 3).

## Context
After ADR-006 a person can sign in only if an administrator already created `hub.user` + an active `hub.membership` (CLI `provision-users`). T-0701a gives tenant administrators a way to add, change and suspend members from the app. Spec: `specs/0011-user-invitations.md`.

## Decisions
1. **Table `hub.invitation`** (`@tenant`, RLS ENABLE + FORCE + `tenant_isolation`; migration `hub_023_invitation.sql`). Columns: `email` (lowercase, trimmed, CHECK), `role_id` (SET NULL if the role is deleted), `status` (`pending|accepted|revoked|expired`), `expected_entra_tid` (optional uuid), `invited_by`, `accepted_by_user_id`, `expires_at`. Partial unique index `(tenant_id, email) WHERE status='pending'`. **No token and no secret.** Expiry is applied lazily (an old pending row is treated as expired and replaced on the next invite).
2. **Acceptance happens at sign-in, not by link** (OQ-021 A). `decideSignIn` evaluates the invitations of the stored `hub.user` email (or of the Entra email for a first login) on **every** login, after the `AUTH_ALLOWED_ENTRA_TENANTS` and issuer checks, which an invitation never bypasses. Each applicable invitation is accepted in its own `withTenant` transaction: lock the invitation → ensure user → ensure identity → check existing membership → insert membership → close invitation → audit `iam.invitation.accept`. Any conflict (identity linked elsewhere, role deleted, membership already exists) aborts that transaction and leaves nothing half-written; an existing membership is never modified. Two tabs racing: the loser sees the invitation already accepted by the same identity and counts as accepted.
3. **Optional pre-binding of the Entra tenant** (OQ-023 A, closes OQ-020 B): `expected_entra_tid` must equal the token `tid` or the invitation is refused (`invitation_tid_mismatch`). `oid` is **not** pre-bound; the identity key remains the Auth.js `sub`.
4. **Delivery** (OQ-022 C): no email is sent. The UI shows the sign-in URL (`/login`) to copy. Transactional email needs a later spec (cost, nDSG).
5. **Privilege rules** (OQ-024 A), enforced by a pure planner (`packages/db/src/invitations/plan.ts`) called from the repository, never only in the UI: a role can be granted only if its permissions are covered by the actor's; only an Owner (role holding `*`) invites or manages an Owner; **the last active Owner cannot be demoted or suspended** (row lock `FOR UPDATE` on the tenant's active Owner memberships, proven by a deterministic race test); a missing permission is rejected before any tenant fact is revealed.
6. **Limits** (provisional, OQ-026): 14 days expiry, 100 pending per tenant, 10 invitations created per minute per tenant (`pending_limit`, `rate_limit`). Constants live in `queries/invitations.ts`.
7. **API:** tRPC router `members` (`listInvitations`, `invite`, `revokeInvitation`, `changeRole`, `suspendMember`, `reactivateMember`), all `permissionProcedure('platform.users.manage')`, strict Zod in/out; denials become `TRPCError` with a stable reason (never email or slug). **UI:** `admin/users` (invite form, invitations table, per-member actions with confirmation for suspension), ES/EN.
8. **Audit:** `iam.invitation.create|revoke|accept`, `iam.member.role_change|suspend|reactivate`, written in the same transaction; payloads carry no email.
9. **Scope split** (OQ-025 A): this ADR covers invitations and members (T-0701a). The role editor is T-0701b, a separate spec.

## Threat model (summary)
- An invitation is a **prior authorisation, not a credential**: whoever controls that email address in an allowed Entra directory can accept it. Mitigations: `AUTH_ALLOWED_ENTRA_TENANTS`, optional `expected_entra_tid`, expiry, revocation, audit trail, and the privilege rules above. A mistyped email can grant access to the wrong person until it is revoked or expires.
- Cross-tenant: RLS FORCE + explicit `tenant_id` filter in every query + cross-tenant tests that fail without the policy (`rls-check` includes `invitation`).
- Enumeration: error reasons are stable codes (never the raw server message), and `already_member` is raised only for the acting tenant; a dedicated enumeration test was **not** written (**Unknown**). Another tenant's slug returns 404 in the UI.
- Retention: invitations are kept (status history) with no PII beyond the email; a retention period is **not defined** (to decide with OQ-005).

## Consequences
- + Administrators can onboard and offboard without a deploy; `provision-users` stays as the emergency/bootstrap path.
- − No email: the administrator must share the link out of band.
- − Real Entra acceptance is **not tested** (no Entra app yet); the logic is covered with a simulated store and a real database.
- Rollback: `DROP TABLE hub.invitation` (no inbound dependencies); memberships already created remain.

## Evidence (local, ephemeral PG16; CI/PG17 **Unknown**)
`pnpm verify` exit 0 — 59 files, 679 tests, `rls-check` OK; Playwright `invitations.spec.ts` (demo mode) and `invitations-permissions.spec.ts` (`AUTH_MODE=entra`, seeded sessions); axe-core audit of `admin/users` with no own violations.
