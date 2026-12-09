# 0003 — Data Model

> Decisión actual del propietario, 2026-11-29. Supabase Auth, una empresa por usuario y CRM para hoteles, inmobiliarias e IT/MSP. `specs/0010-sector-crm.md` y ADR-007 sustituyen las referencias Entra y acceso multiempresa del mismo usuario en esta fase.

**Status:** APPROVED · **Owner:** Software Architect · **Last updated:** 2026-07-04

> Convention: tables tagged `@tenant` carry `tenant_id uuid not null` and are RLS-protected. Platform tables (no tag) are global. All tables: `id uuid pk`, `created_at`, `updated_at`. Soft delete via `deleted_at` where noted.

## Platform (global) tables

- **organization** — a tenant. `id`, `name`, `slug`, `industry` (fk template id), `active_modules text[]`, `plan`, `status`, `region`.
- **user** — global identity. `id`, `email`, `name`, `avatar_url`, `locale`, `sso_subject` (deprecated, T-0105), `provider`, `provider_account_id` (unique pair — T-0105, ADR-006).
- **membership** `@tenant` — links user↔organization with a role. `user_id`, `tenant_id`, `role_id`, `status`. Source of truth for which tenants a session may act as (T-0105).
- **role** `@tenant` — `name`, `permissions text[]` (permission keys from `config/rbac.json`).
- **account** — Auth.js OAuth link (T-0105, migration 012). `user_id`, `provider`, `provider_account_id`, tokens. Not `@tenant`; RLS `service_role_only` (see ADR-006 §4).
- **session** — Auth.js persisted session (T-0105, migration 012). `user_id`, `session_token`, `expires_at`. Not `@tenant`; RLS `service_role_only`.
- **api_key** `@tenant` — hashed key, `scopes text[]`, `last_used_at`.
- **audit_log** `@tenant` — append-only. `actor_id text`, `action`, `entity_type`, `entity_id text`, `payload jsonb`, `created_at`. Implemented in `packages/db/src/schema/itsm.ts`. `ip` and `trace_id` are a future evolution (OQ-010). No updates/deletes.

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
