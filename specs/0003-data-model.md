# 0003 — Data Model

**Status:** APPROVED · **Owner:** Software Architect · **Last updated:** 2026-12-11

> Convention: tables tagged `@tenant` carry `tenant_id uuid not null` and are RLS-protected. Platform tables (no tag) are global. All tables: `id uuid pk`, `created_at`, `updated_at`. Soft delete via `deleted_at` where noted.

## Platform (global) tables

- **organization** — a tenant. `id`, `name`, `slug`, `industry` (fk template id), `active_modules text[]`, `plan`, `status`, `region`.
- **user** — global identity (not `@tenant`). `id`, `email` (unique; matched case-insensitively at first login), `name`, `avatar_url`, `locale`, `sso_subject` (deprecated, superseded by `provider_account_id`, kept one release), `provider` (the Auth.js provider id, `microsoft-entra-id`), `provider_account_id` (the IdP subject, Auth.js `sub`; unique together with `provider` via the partial index `user_provider_account_key`, `WHERE provider IS NOT NULL AND provider_account_id IS NOT NULL`), `auth_user_id uuid` (legacy link to Supabase Auth from `hub_013`; **unused by the app**; keep-or-drop is a pending CTO decision, plan T-1053 §7 point 3). Users are never created by the sign-in flow (OQ-018 A): they are seeded or provisioned by an administrator.
- **membership** `@tenant` — links user↔organization with a role. `user_id`, `tenant_id`, `role_id` (nullable), `status`. Source of truth for which tenants a session may act as (T-0105). Only `status = 'active'` counts; a membership without a role grants no permissions (`[]`).
- **role** `@tenant` — `name`, `permissions text[]` (permission keys from `config/rbac.json`, or `domain.*` wildcards; `*` only in the protected Owner role). Managed from the app by T-0701b (ADR-008): unique `(tenant_id, name)` in the DB, case-insensitive in the rule; `updated_at` doubles as the optimistic-concurrency `version`. Deleting a role in use is refused; `invitation.role_id` is SET NULL.
- **account** — Auth.js OAuth link (T-0105, migration `hub_012`). `user_id` (→ `user`, cascade), `type` (`oidc`), `provider`, `provider_account_id` (unique together), plus the standard Auth.js token columns (`refresh_token`, `access_token`, `expires_at`, `token_type`, `scope`, `id_token`, `session_state`) which the app **does not populate**: only identifiers are stored. Not `@tenant`; RLS enabled + forced with policy `service_role_only` (`USING (false)`); `authenticated` has no grants (`hub_022`). Written only by `linkIdentity()` at first login, together with `user.provider`/`provider_account_id`, in one transaction.
- **session** — Auth.js persisted session (T-0105, migration `hub_012`). `user_id` (→ `user`, cascade), `session_token` (unique; holds the **SHA-256 hex digest** of the cookie value, never the cookie itself — ADR-006 amendment), `expires_at`, `created_at`. Not `@tenant`; RLS enabled + forced with policy `service_role_only`; `authenticated` has no grants (`hub_022`). Lifetime 8 h, refreshed hourly (implementation default).
- **invitation** `@tenant` — T-0701a, migration `hub_023` (**applied to the shared Supabase project 2026-12-12**; ADR-007). `email` (lowercase, trimmed), `role_id` (→ `role`, SET NULL), `status` (`pending|accepted|revoked|expired`), `expected_entra_tid uuid` (optional), `invited_by`, `accepted_by_user_id`, `expires_at`, timestamps. Unique partial index `(tenant_id, email) WHERE status='pending'`. RLS ENABLE + FORCE, policy `tenant_isolation`. Carries no token. Accepted at sign-in (`acceptInvitationsForSignIn`), which creates the `membership`; it never edits an existing one.
- **org_setting** `@tenant` — T-0702a, migration `hub_024` (**applied to the shared Supabase project 2026-12-12**; ADR-009). `tenant_id` (PK → `organization`, CASCADE), `invitation_ttl_days` (1..30, default 14), `invitation_max_pending` (1..500, default 100), `updated_by` (SET NULL), timestamps; `updated_at` is the optimistic-concurrency `version`. No row = defaults. RLS ENABLE + FORCE, policy `tenant_isolation`. The company name stays in `organization.name`.
- **api_key** `@tenant` — hashed key, `scopes text[]`, `last_used_at`.
- **audit_log** `@tenant` — append-only. `actor_id text`, `action`, `entity_type`, `entity_id text`, `payload jsonb`, `created_at`. Implemented in `packages/db/src/schema/itsm.ts`. `ip` and `trace_id` are a future evolution (OQ-010). No updates/deletes.

### Identity and session flow (T-0105 / T-1053)

```mermaid
erDiagram
  USER ||--o{ ACCOUNT : "linked identity (0..1 in practice)"
  USER ||--o{ SESSION : "persisted sessions (token hash)"
  USER ||--o{ MEMBERSHIP : "tenants it may act as"
  ORGANIZATION ||--o{ MEMBERSHIP : ""
  ROLE ||--o{ MEMBERSHIP : "permissions text[]"
  ORGANIZATION ||--o{ ROLE : ""
  ORGANIZATION ||--o{ INVITATION : "pending/accepted/revoked/expired"
  ROLE ||--o{ INVITATION : "role to grant (SET NULL)"
```

Invariants (enforced in code and covered by tests, see `specs/0009-real-auth.md` and ADR-006 amendment):
- **Permissions come only from `membership` + `role` of the tenant being requested**; never `['*']` in `AUTH_MODE=entra`. No session, expired session, unknown tenant, tenant without membership, suspended membership or missing role → no permissions.
- **One identity per user**: a user already linked to an IdP identity cannot be linked to a second one; the same identity cannot be linked to two users (unique constraints).
- **Reads of `session`/`account` happen server-side only** (`DATABASE_URL`); the policies deny everything else.
- `membership` is read per tenant inside `withTenant()` with an explicit `tenant_id` filter (the app role has BYPASSRLS). The single exception is `hasAnyActiveMembership(userId)`, a cross-tenant boolean used only at first login.

## AI layer

- **ai_agent** `@tenant` — `name`, `specialty`, `objective`, `model`, `system_prompt`, `tools jsonb`, `knowledge_source_ids uuid[]`, `permissions text[]`, `channels jsonb`, `status`.
- **ai_cost_ledger** `@tenant` — `agent_id`, `model`, `input_tokens`, `output_tokens`, `cost_usd`, `cost_tag`, `trace_id`.
- **workflow** `@tenant` — `name`, `status`, `graph jsonb` (nodes+edges), `trigger jsonb`.
- **workflow_run** `@tenant` — `workflow_id`, `status`, `steps jsonb` (per-step log), `started_at`, `finished_at`.
- **knowledge_source** `@tenant` — `type` (pdf|sharepoint|confluence|notion|gdrive|onedrive|web|faq|db), `config jsonb`, `sync_status`. (Migration 011.)
- **document** `@tenant` — `source_id` (nullable → knowledge_source), `filename`, `mime`, `size_bytes`, `storage_key` (Supabase Storage `hub-documents`, ADR-004 — supersedes the pre-ADR-001 `s3_key`), `doc_type` (classified), `extracted jsonb` (summary/entities/counts — full text lives in embedding chunks), `status` (uploaded|extracting|indexed|failed), `error`, `created_by`. (Migration 011.)
- **embedding** `@tenant` — `source_type`, `source_id`, `chunk_index` (unique per tenant+source+chunk, migration 011 — multi-chunk documents), `content text`, `embedding vector(1024)` (Voyage `voyage-4-lite`, ADR-005, migration 010; HNSW cosine index). Queries always filtered by `tenant_id`.

## Example module tables

### ITSM (reference module)
- **itsm_ticket** `@tenant` — `code`, `subject`, `body`, `status` (open|pending|resolved|closed), `priority`, `sla_due_at`, `assignee_id`, `client_id`, `source` (email|portal|api).
- **itsm_asset** `@tenant` — `name`, `type`, `client_id`, `attributes jsonb`.
- **itsm_comment** `@tenant` — `ticket_id`, `author_id`, `body`, `is_ai boolean`.

### CRM
- **crm_contact**, **crm_account**, **crm_deal** `@tenant` — standard pipeline entities.

### Hotel Ops
- **hotel_reservation**, **hotel_room**, **hotel_housekeeping_task** `@tenant`.

### Legal
- **legal_case**, **legal_contract**, **legal_document** `@tenant`.

> Module tables are only created when their migration runs; a tenant not using a module still has the tables (shared schema) but never rows — RLS + empty data keeps it invisible. Table creation is by module, not by tenant.

## RLS policy template (applied to every `@tenant` table)

```sql
ALTER TABLE itsm_ticket ENABLE ROW LEVEL SECURITY;
ALTER TABLE itsm_ticket FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tenant_isolation ON itsm_ticket;
CREATE POLICY tenant_isolation ON itsm_ticket
  USING (tenant_id = (SELECT current_setting('app.tenant_id', true))::uuid)
  WITH CHECK (tenant_id = (SELECT current_setting('app.tenant_id', true))::uuid);
```

The `db:migrate` step generates one such policy per tagged table; `rls-check` fails CI if any tagged table is missing `ENABLE` + a policy.

## Relationships (summary)

`organization 1─* membership *─1 user` · `organization 1─* role` · `ai_agent *─* knowledge_source` · `workflow 1─* workflow_run` · `itsm_ticket *─1 crm_contact (client)` · `document *─1 knowledge_source`.
