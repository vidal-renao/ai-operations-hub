-- Isolated schema-only rehearsal from Supabase hub catalogs (2026-12-06).
-- No rows, managed objects, or cluster jobs. Requires PostgreSQL 17 with pgvector.
BEGIN;
DO $$ BEGIN IF current_database() <> 'hub_crm_rehearsal' OR current_setting('server_version_num')::int / 10000 <> 17 THEN RAISE EXCEPTION 'Expected isolated hub_crm_rehearsal on PostgreSQL 17'; END IF; END $$;
CREATE SCHEMA IF NOT EXISTS extensions;
CREATE EXTENSION IF NOT EXISTS vector WITH SCHEMA extensions;
SET LOCAL search_path = pg_catalog, extensions;
CREATE SCHEMA hub;
CREATE ROLE anon NOLOGIN;
CREATE ROLE authenticated NOLOGIN;
GRANT USAGE ON SCHEMA hub TO anon, authenticated;
CREATE SEQUENCE hub."itsm_ticket_seq" AS bigint INCREMENT BY 1 MINVALUE 1 NO MAXVALUE START WITH 1 CACHE 1 NO CYCLE;
CREATE TABLE hub."account" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "user_id" uuid NOT NULL,
  "type" text NOT NULL,
  "provider" text NOT NULL,
  "provider_account_id" text NOT NULL,
  "refresh_token" text,
  "access_token" text,
  "expires_at" integer,
  "token_type" text,
  "scope" text,
  "id_token" text,
  "session_state" text
);
CREATE TABLE hub."ai_agent" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "tenant_id" uuid NOT NULL,
  "name" text NOT NULL,
  "specialty" text,
  "objective" text,
  "model" text DEFAULT 'claude-haiku-4-5-20251001'::text NOT NULL,
  "system_prompt" text,
  "tools" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "knowledge_source_ids" uuid[] DEFAULT '{}'::uuid[] NOT NULL,
  "permissions" text[] DEFAULT '{}'::text[] NOT NULL,
  "channels" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "status" text DEFAULT 'draft'::text NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE hub."ai_agent_run" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "tenant_id" uuid NOT NULL,
  "agent_id" uuid NOT NULL,
  "input" text NOT NULL,
  "output" text,
  "status" text DEFAULT 'succeeded'::text NOT NULL,
  "steps" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "prompt_tokens" integer DEFAULT 0 NOT NULL,
  "completion_tokens" integer DEFAULT 0 NOT NULL,
  "cost_usd" double precision DEFAULT 0 NOT NULL,
  "trace_id" text,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE hub."ai_cost_ledger" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "tenant_id" uuid NOT NULL,
  "agent_id" text DEFAULT 'copilot'::text NOT NULL,
  "model" text NOT NULL,
  "prompt_tokens" integer DEFAULT 0 NOT NULL,
  "completion_tokens" integer DEFAULT 0 NOT NULL,
  "total_tokens" integer DEFAULT 0 NOT NULL,
  "estimated_cost_usd" double precision DEFAULT 0 NOT NULL,
  "cost_tag" text NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE hub."api_key" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "tenant_id" uuid NOT NULL,
  "name" text NOT NULL,
  "key_prefix" text NOT NULL,
  "key_hash" text NOT NULL,
  "scopes" text[] DEFAULT '{}'::text[] NOT NULL,
  "status" text DEFAULT 'active'::text NOT NULL,
  "last_used_at" timestamp with time zone,
  "expires_at" timestamp with time zone,
  "created_by" text NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE hub."api_rate_limit" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "tenant_id" uuid NOT NULL,
  "api_key_id" uuid NOT NULL,
  "window_start" timestamp with time zone NOT NULL,
  "request_count" integer DEFAULT 0 NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE hub."audit_log" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "tenant_id" uuid NOT NULL,
  "actor_id" text,
  "action" text NOT NULL,
  "entity_type" text NOT NULL,
  "entity_id" text NOT NULL,
  "payload" jsonb,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE hub."cron_heartbeat" (
  "id" integer DEFAULT 1 NOT NULL,
  "last_tick_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE hub."document" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "tenant_id" uuid NOT NULL,
  "source_id" uuid,
  "filename" text NOT NULL,
  "mime" text NOT NULL,
  "size_bytes" integer DEFAULT 0 NOT NULL,
  "storage_key" text NOT NULL,
  "doc_type" text,
  "extracted" jsonb,
  "status" text DEFAULT 'uploaded'::text NOT NULL,
  "error" text,
  "created_by" text DEFAULT 'unknown'::text NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE hub."embedding" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "tenant_id" uuid NOT NULL,
  "source_type" text NOT NULL,
  "source_id" text NOT NULL,
  "content" text NOT NULL,
  "embedding" vector(1024),
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "chunk_index" integer DEFAULT 0 NOT NULL
);
CREATE TABLE hub."itsm_asset" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "tenant_id" uuid NOT NULL,
  "name" text NOT NULL,
  "type" text DEFAULT 'other'::text NOT NULL,
  "serial_number" text,
  "status" text DEFAULT 'active'::text NOT NULL,
  "assigned_to" text,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  "client_id" text,
  "attributes" jsonb DEFAULT '{}'::jsonb NOT NULL
);
CREATE TABLE hub."itsm_comment" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "tenant_id" uuid NOT NULL,
  "ticket_id" uuid NOT NULL,
  "author_id" text DEFAULT 'system'::text NOT NULL,
  "body" text NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE hub."itsm_ticket" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "tenant_id" uuid NOT NULL,
  "ticket_number" text NOT NULL,
  "title" text NOT NULL,
  "description" text,
  "status" text DEFAULT 'open'::text NOT NULL,
  "priority" text DEFAULT 'medium'::text NOT NULL,
  "assignee_id" text,
  "asset_id" uuid,
  "created_by" text DEFAULT 'system'::text NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  "sla_due_at" timestamp with time zone,
  "sla_breached_at" timestamp with time zone,
  "client_id" text,
  "source" text DEFAULT 'portal'::text NOT NULL
);
CREATE TABLE hub."knowledge_source" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "tenant_id" uuid NOT NULL,
  "type" text NOT NULL,
  "config" jsonb DEFAULT '{}'::jsonb NOT NULL,
  "sync_status" text DEFAULT 'idle'::text NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE hub."membership" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "tenant_id" uuid NOT NULL,
  "user_id" uuid NOT NULL,
  "role_id" uuid,
  "status" text DEFAULT 'active'::text NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE hub."organization" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "name" text NOT NULL,
  "slug" text NOT NULL,
  "industry" text NOT NULL,
  "active_modules" text[] DEFAULT '{}'::text[] NOT NULL,
  "plan" text DEFAULT 'starter'::text NOT NULL,
  "status" text DEFAULT 'active'::text NOT NULL,
  "region" text DEFAULT 'eu-central-1'::text NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE hub."organization_settings" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "tenant_id" uuid NOT NULL,
  "display_name" text,
  "support_email" text,
  "default_locale" text DEFAULT 'en'::text NOT NULL,
  "timezone" text DEFAULT 'UTC'::text NOT NULL,
  "allowed_email_domains" text[] DEFAULT '{}'::text[] NOT NULL,
  "ai_enabled" boolean DEFAULT true NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE hub."role" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "tenant_id" uuid NOT NULL,
  "name" text NOT NULL,
  "permissions" text[] DEFAULT '{}'::text[] NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE hub."session" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "user_id" uuid NOT NULL,
  "session_token" text NOT NULL,
  "expires_at" timestamp with time zone NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE hub."user" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "email" text NOT NULL,
  "name" text,
  "avatar_url" text,
  "locale" text DEFAULT 'en'::text NOT NULL,
  "sso_subject" text,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  "provider" text,
  "provider_account_id" text,
  "auth_user_id" uuid
);
CREATE TABLE hub."workflow" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "tenant_id" uuid NOT NULL,
  "name" text NOT NULL,
  "description" text,
  "status" text DEFAULT 'draft'::text NOT NULL,
  "graph" jsonb NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE hub."workflow_run" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "tenant_id" uuid NOT NULL,
  "workflow_id" uuid NOT NULL,
  "status" text DEFAULT 'queued'::text NOT NULL,
  "trigger_payload" jsonb,
  "steps" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "error" text,
  "started_at" timestamp with time zone,
  "finished_at" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "attempts" integer DEFAULT 0 NOT NULL,
  "max_attempts" integer DEFAULT 3 NOT NULL,
  "next_retry_at" timestamp with time zone
);
ALTER TABLE hub."account" ADD CONSTRAINT "account_pkey" PRIMARY KEY (id);
ALTER TABLE hub."account" ADD CONSTRAINT "account_provider_provider_account_id_key" UNIQUE (provider, provider_account_id);
ALTER TABLE hub."ai_agent" ADD CONSTRAINT "ai_agent_pkey" PRIMARY KEY (id);
ALTER TABLE hub."ai_agent_run" ADD CONSTRAINT "ai_agent_run_pkey" PRIMARY KEY (id);
ALTER TABLE hub."ai_cost_ledger" ADD CONSTRAINT "ai_cost_ledger_pkey" PRIMARY KEY (id);
ALTER TABLE hub."api_key" ADD CONSTRAINT "api_key_key_hash_key" UNIQUE (key_hash);
ALTER TABLE hub."api_key" ADD CONSTRAINT "api_key_pkey" PRIMARY KEY (id);
ALTER TABLE hub."api_key" ADD CONSTRAINT "api_key_status_check" CHECK ((status = ANY (ARRAY['active'::text, 'revoked'::text])));
ALTER TABLE hub."api_rate_limit" ADD CONSTRAINT "api_rate_limit_api_key_id_window_start_key" UNIQUE (api_key_id, window_start);
ALTER TABLE hub."api_rate_limit" ADD CONSTRAINT "api_rate_limit_pkey" PRIMARY KEY (id);
ALTER TABLE hub."api_rate_limit" ADD CONSTRAINT "api_rate_limit_request_count_check" CHECK ((request_count >= 0));
ALTER TABLE hub."audit_log" ADD CONSTRAINT "audit_log_pkey" PRIMARY KEY (id);
ALTER TABLE hub."cron_heartbeat" ADD CONSTRAINT "cron_heartbeat_id_check" CHECK ((id = 1));
ALTER TABLE hub."cron_heartbeat" ADD CONSTRAINT "cron_heartbeat_pkey" PRIMARY KEY (id);
ALTER TABLE hub."document" ADD CONSTRAINT "document_pkey" PRIMARY KEY (id);
ALTER TABLE hub."embedding" ADD CONSTRAINT "embedding_pkey" PRIMARY KEY (id);
ALTER TABLE hub."embedding" ADD CONSTRAINT "embedding_tenant_source_chunk_key" UNIQUE (tenant_id, source_type, source_id, chunk_index);
ALTER TABLE hub."itsm_asset" ADD CONSTRAINT "itsm_asset_pkey" PRIMARY KEY (id);
ALTER TABLE hub."itsm_comment" ADD CONSTRAINT "itsm_comment_pkey" PRIMARY KEY (id);
ALTER TABLE hub."itsm_ticket" ADD CONSTRAINT "itsm_ticket_pkey" PRIMARY KEY (id);
ALTER TABLE hub."itsm_ticket" ADD CONSTRAINT "itsm_ticket_source_check" CHECK ((source = ANY (ARRAY['portal'::text, 'email'::text, 'api'::text, 'workflow'::text])));
ALTER TABLE hub."knowledge_source" ADD CONSTRAINT "knowledge_source_pkey" PRIMARY KEY (id);
ALTER TABLE hub."membership" ADD CONSTRAINT "membership_pkey" PRIMARY KEY (id);
ALTER TABLE hub."membership" ADD CONSTRAINT "membership_tenant_id_user_id_key" UNIQUE (tenant_id, user_id);
ALTER TABLE hub."organization" ADD CONSTRAINT "organization_pkey" PRIMARY KEY (id);
ALTER TABLE hub."organization_settings" ADD CONSTRAINT "organization_settings_default_locale_check" CHECK ((default_locale = ANY (ARRAY['en'::text, 'es'::text, 'de'::text])));
ALTER TABLE hub."organization_settings" ADD CONSTRAINT "organization_settings_pkey" PRIMARY KEY (id);
ALTER TABLE hub."organization_settings" ADD CONSTRAINT "organization_settings_tenant_id_key" UNIQUE (tenant_id);
ALTER TABLE hub."organization" ADD CONSTRAINT "organization_slug_key" UNIQUE (slug);
ALTER TABLE hub."role" ADD CONSTRAINT "role_pkey" PRIMARY KEY (id);
ALTER TABLE hub."role" ADD CONSTRAINT "role_tenant_id_name_key" UNIQUE (tenant_id, name);
ALTER TABLE hub."session" ADD CONSTRAINT "session_pkey" PRIMARY KEY (id);
ALTER TABLE hub."session" ADD CONSTRAINT "session_session_token_key" UNIQUE (session_token);
ALTER TABLE hub."user" ADD CONSTRAINT "user_email_key" UNIQUE (email);
ALTER TABLE hub."user" ADD CONSTRAINT "user_pkey" PRIMARY KEY (id);
ALTER TABLE hub."workflow" ADD CONSTRAINT "workflow_pkey" PRIMARY KEY (id);
ALTER TABLE hub."workflow_run" ADD CONSTRAINT "workflow_run_pkey" PRIMARY KEY (id);
ALTER TABLE hub."account" ADD CONSTRAINT "account_user_id_fkey" FOREIGN KEY (user_id) REFERENCES hub."user"(id) ON DELETE CASCADE;
ALTER TABLE hub."ai_agent_run" ADD CONSTRAINT "ai_agent_run_agent_id_fkey" FOREIGN KEY (agent_id) REFERENCES hub.ai_agent(id) ON DELETE CASCADE;
ALTER TABLE hub."ai_agent_run" ADD CONSTRAINT "ai_agent_run_tenant_id_fkey" FOREIGN KEY (tenant_id) REFERENCES hub.organization(id) ON DELETE CASCADE;
ALTER TABLE hub."ai_agent" ADD CONSTRAINT "ai_agent_tenant_id_fkey" FOREIGN KEY (tenant_id) REFERENCES hub.organization(id) ON DELETE CASCADE;
ALTER TABLE hub."ai_cost_ledger" ADD CONSTRAINT "ai_cost_ledger_tenant_id_fkey" FOREIGN KEY (tenant_id) REFERENCES hub.organization(id) ON DELETE CASCADE;
ALTER TABLE hub."api_key" ADD CONSTRAINT "api_key_tenant_id_fkey" FOREIGN KEY (tenant_id) REFERENCES hub.organization(id) ON DELETE CASCADE;
ALTER TABLE hub."api_rate_limit" ADD CONSTRAINT "api_rate_limit_api_key_id_fkey" FOREIGN KEY (api_key_id) REFERENCES hub.api_key(id) ON DELETE CASCADE;
ALTER TABLE hub."api_rate_limit" ADD CONSTRAINT "api_rate_limit_tenant_id_fkey" FOREIGN KEY (tenant_id) REFERENCES hub.organization(id) ON DELETE CASCADE;
ALTER TABLE hub."audit_log" ADD CONSTRAINT "audit_log_tenant_id_fkey" FOREIGN KEY (tenant_id) REFERENCES hub.organization(id) ON DELETE CASCADE;
ALTER TABLE hub."document" ADD CONSTRAINT "document_source_id_fkey" FOREIGN KEY (source_id) REFERENCES hub.knowledge_source(id) ON DELETE SET NULL;
ALTER TABLE hub."document" ADD CONSTRAINT "document_tenant_id_fkey" FOREIGN KEY (tenant_id) REFERENCES hub.organization(id) ON DELETE CASCADE;
ALTER TABLE hub."embedding" ADD CONSTRAINT "embedding_tenant_id_fkey" FOREIGN KEY (tenant_id) REFERENCES hub.organization(id) ON DELETE CASCADE;
ALTER TABLE hub."itsm_asset" ADD CONSTRAINT "itsm_asset_tenant_id_fkey" FOREIGN KEY (tenant_id) REFERENCES hub.organization(id) ON DELETE CASCADE;
ALTER TABLE hub."itsm_comment" ADD CONSTRAINT "itsm_comment_tenant_id_fkey" FOREIGN KEY (tenant_id) REFERENCES hub.organization(id) ON DELETE CASCADE;
ALTER TABLE hub."itsm_comment" ADD CONSTRAINT "itsm_comment_ticket_id_fkey" FOREIGN KEY (ticket_id) REFERENCES hub.itsm_ticket(id) ON DELETE CASCADE;
ALTER TABLE hub."itsm_ticket" ADD CONSTRAINT "itsm_ticket_asset_id_fkey" FOREIGN KEY (asset_id) REFERENCES hub.itsm_asset(id) ON DELETE SET NULL;
ALTER TABLE hub."itsm_ticket" ADD CONSTRAINT "itsm_ticket_tenant_id_fkey" FOREIGN KEY (tenant_id) REFERENCES hub.organization(id) ON DELETE CASCADE;
ALTER TABLE hub."knowledge_source" ADD CONSTRAINT "knowledge_source_tenant_id_fkey" FOREIGN KEY (tenant_id) REFERENCES hub.organization(id) ON DELETE CASCADE;
ALTER TABLE hub."membership" ADD CONSTRAINT "membership_role_id_fkey" FOREIGN KEY (role_id) REFERENCES hub.role(id) ON DELETE SET NULL;
ALTER TABLE hub."membership" ADD CONSTRAINT "membership_tenant_id_fkey" FOREIGN KEY (tenant_id) REFERENCES hub.organization(id) ON DELETE CASCADE;
ALTER TABLE hub."membership" ADD CONSTRAINT "membership_user_id_fkey" FOREIGN KEY (user_id) REFERENCES hub."user"(id) ON DELETE CASCADE;
ALTER TABLE hub."organization_settings" ADD CONSTRAINT "organization_settings_tenant_id_fkey" FOREIGN KEY (tenant_id) REFERENCES hub.organization(id) ON DELETE CASCADE;
ALTER TABLE hub."role" ADD CONSTRAINT "role_tenant_id_fkey" FOREIGN KEY (tenant_id) REFERENCES hub.organization(id) ON DELETE CASCADE;
ALTER TABLE hub."session" ADD CONSTRAINT "session_user_id_fkey" FOREIGN KEY (user_id) REFERENCES hub."user"(id) ON DELETE CASCADE;
ALTER TABLE hub."workflow_run" ADD CONSTRAINT "workflow_run_tenant_id_fkey" FOREIGN KEY (tenant_id) REFERENCES hub.organization(id) ON DELETE CASCADE;
ALTER TABLE hub."workflow_run" ADD CONSTRAINT "workflow_run_workflow_id_fkey" FOREIGN KEY (workflow_id) REFERENCES hub.workflow(id) ON DELETE CASCADE;
ALTER TABLE hub."workflow" ADD CONSTRAINT "workflow_tenant_id_fkey" FOREIGN KEY (tenant_id) REFERENCES hub.organization(id) ON DELETE CASCADE;
CREATE UNIQUE INDEX user_provider_account_key ON hub."user" USING btree (provider, provider_account_id) WHERE ((provider IS NOT NULL) AND (provider_account_id IS NOT NULL));
CREATE UNIQUE INDEX hub_user_auth_user_id_uniq ON hub."user" USING btree (auth_user_id) WHERE (auth_user_id IS NOT NULL);
CREATE INDEX idx_role_tenant ON hub.role USING btree (tenant_id);
CREATE INDEX idx_membership_tenant ON hub.membership USING btree (tenant_id);
CREATE INDEX idx_membership_user ON hub.membership USING btree (user_id);
CREATE INDEX idx_membership_role_id ON hub.membership USING btree (role_id) WHERE (role_id IS NOT NULL);
CREATE INDEX idx_itsm_asset_tenant_client ON hub.itsm_asset USING btree (tenant_id, client_id) WHERE (client_id IS NOT NULL);
CREATE INDEX itsm_comment_ticket ON hub.itsm_comment USING btree (ticket_id);
CREATE INDEX idx_itsm_comment_tenant_id ON hub.itsm_comment USING btree (tenant_id);
CREATE INDEX audit_log_tenant_entity ON hub.audit_log USING btree (tenant_id, entity_type, entity_id);
CREATE INDEX ai_cost_ledger_tenant_created_idx ON hub.ai_cost_ledger USING btree (tenant_id, created_at DESC);
CREATE INDEX itsm_ticket_tenant_status ON hub.itsm_ticket USING btree (tenant_id, status);
CREATE INDEX itsm_ticket_tenant_priority ON hub.itsm_ticket USING btree (tenant_id, priority);
CREATE INDEX idx_itsm_ticket_tenant_sla_due ON hub.itsm_ticket USING btree (tenant_id, sla_due_at) WHERE ((sla_due_at IS NOT NULL) AND (sla_breached_at IS NULL));
CREATE INDEX idx_itsm_ticket_tenant_client ON hub.itsm_ticket USING btree (tenant_id, client_id) WHERE (client_id IS NOT NULL);
CREATE INDEX idx_itsm_ticket_asset_id ON hub.itsm_ticket USING btree (asset_id) WHERE (asset_id IS NOT NULL);
CREATE INDEX embedding_hnsw_idx ON hub.embedding USING hnsw (embedding vector_cosine_ops);
CREATE INDEX workflow_tenant_idx ON hub.workflow USING btree (tenant_id);
CREATE INDEX workflow_run_tenant_idx ON hub.workflow_run USING btree (tenant_id);
CREATE INDEX workflow_run_wf_idx ON hub.workflow_run USING btree (workflow_id, created_at DESC);
CREATE INDEX workflow_run_queued_idx ON hub.workflow_run USING btree (created_at) WHERE (status = 'queued'::text);
CREATE INDEX ai_agent_tenant_idx ON hub.ai_agent USING btree (tenant_id);
CREATE INDEX ai_agent_run_tenant_idx ON hub.ai_agent_run USING btree (tenant_id);
CREATE INDEX ai_agent_run_agent_idx ON hub.ai_agent_run USING btree (agent_id, created_at DESC);
CREATE INDEX knowledge_source_tenant_idx ON hub.knowledge_source USING btree (tenant_id);
CREATE INDEX document_tenant_idx ON hub.document USING btree (tenant_id);
CREATE INDEX document_tenant_status_idx ON hub.document USING btree (tenant_id, status);
CREATE INDEX idx_document_source_id ON hub.document USING btree (source_id) WHERE (source_id IS NOT NULL);
CREATE INDEX idx_organization_settings_tenant ON hub.organization_settings USING btree (tenant_id);
CREATE INDEX idx_api_key_tenant_status ON hub.api_key USING btree (tenant_id, status);
CREATE INDEX idx_api_key_prefix ON hub.api_key USING btree (key_prefix);
CREATE INDEX idx_api_rate_limit_tenant_window ON hub.api_rate_limit USING btree (tenant_id, window_start DESC);
CREATE INDEX account_user_idx ON hub.account USING btree (user_id);
CREATE INDEX session_user_idx ON hub.session USING btree (user_id);
CREATE OR REPLACE FUNCTION hub.authenticate_api_key(p_key_hash text)
 RETURNS TABLE(id uuid, tenant_id uuid, scopes text[])
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'hub'
AS $function$
BEGIN
  RETURN QUERY
  UPDATE hub.api_key AS k
     SET last_used_at = now(),
         updated_at = now()
   WHERE k.key_hash = p_key_hash
     AND k.status = 'active'
     AND (k.expires_at IS NULL OR k.expires_at > now())
  RETURNING k.id, k.tenant_id, k.scopes;
END;
$function$;
CREATE OR REPLACE FUNCTION hub.set_ticket_number()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'hub', 'public', 'pg_catalog'
AS $function$
BEGIN
  NEW.ticket_number := 'TICK-' || LPAD(nextval('hub.itsm_ticket_seq')::text, 4, '0');
  RETURN NEW;
END;
$function$;
REVOKE EXECUTE ON FUNCTION hub."authenticate_api_key"(p_key_hash text) FROM PUBLIC;
CREATE TRIGGER trg_ticket_number BEFORE INSERT ON hub.itsm_ticket FOR EACH ROW EXECUTE FUNCTION hub.set_ticket_number();
ALTER TABLE hub."account" ENABLE ROW LEVEL SECURITY;
ALTER TABLE hub."account" FORCE ROW LEVEL SECURITY;
ALTER TABLE hub."ai_agent" ENABLE ROW LEVEL SECURITY;
ALTER TABLE hub."ai_agent" FORCE ROW LEVEL SECURITY;
ALTER TABLE hub."ai_agent_run" ENABLE ROW LEVEL SECURITY;
ALTER TABLE hub."ai_agent_run" FORCE ROW LEVEL SECURITY;
ALTER TABLE hub."ai_cost_ledger" ENABLE ROW LEVEL SECURITY;
ALTER TABLE hub."ai_cost_ledger" FORCE ROW LEVEL SECURITY;
ALTER TABLE hub."api_key" ENABLE ROW LEVEL SECURITY;
ALTER TABLE hub."api_key" FORCE ROW LEVEL SECURITY;
ALTER TABLE hub."api_rate_limit" ENABLE ROW LEVEL SECURITY;
ALTER TABLE hub."api_rate_limit" FORCE ROW LEVEL SECURITY;
ALTER TABLE hub."audit_log" ENABLE ROW LEVEL SECURITY;
ALTER TABLE hub."audit_log" FORCE ROW LEVEL SECURITY;
ALTER TABLE hub."cron_heartbeat" ENABLE ROW LEVEL SECURITY;
ALTER TABLE hub."document" ENABLE ROW LEVEL SECURITY;
ALTER TABLE hub."document" FORCE ROW LEVEL SECURITY;
ALTER TABLE hub."embedding" ENABLE ROW LEVEL SECURITY;
ALTER TABLE hub."embedding" FORCE ROW LEVEL SECURITY;
ALTER TABLE hub."itsm_asset" ENABLE ROW LEVEL SECURITY;
ALTER TABLE hub."itsm_asset" FORCE ROW LEVEL SECURITY;
ALTER TABLE hub."itsm_comment" ENABLE ROW LEVEL SECURITY;
ALTER TABLE hub."itsm_comment" FORCE ROW LEVEL SECURITY;
ALTER TABLE hub."itsm_ticket" ENABLE ROW LEVEL SECURITY;
ALTER TABLE hub."itsm_ticket" FORCE ROW LEVEL SECURITY;
ALTER TABLE hub."knowledge_source" ENABLE ROW LEVEL SECURITY;
ALTER TABLE hub."knowledge_source" FORCE ROW LEVEL SECURITY;
ALTER TABLE hub."membership" ENABLE ROW LEVEL SECURITY;
ALTER TABLE hub."membership" FORCE ROW LEVEL SECURITY;
ALTER TABLE hub."organization" ENABLE ROW LEVEL SECURITY;
ALTER TABLE hub."organization_settings" ENABLE ROW LEVEL SECURITY;
ALTER TABLE hub."organization_settings" FORCE ROW LEVEL SECURITY;
ALTER TABLE hub."role" ENABLE ROW LEVEL SECURITY;
ALTER TABLE hub."role" FORCE ROW LEVEL SECURITY;
ALTER TABLE hub."session" ENABLE ROW LEVEL SECURITY;
ALTER TABLE hub."session" FORCE ROW LEVEL SECURITY;
ALTER TABLE hub."user" ENABLE ROW LEVEL SECURITY;
ALTER TABLE hub."workflow" ENABLE ROW LEVEL SECURITY;
ALTER TABLE hub."workflow" FORCE ROW LEVEL SECURITY;
ALTER TABLE hub."workflow_run" ENABLE ROW LEVEL SECURITY;
ALTER TABLE hub."workflow_run" FORCE ROW LEVEL SECURITY;
CREATE POLICY "service_role_only" ON hub."account" AS PERMISSIVE FOR ALL TO PUBLIC USING (false);
CREATE POLICY "tenant_isolation" ON hub."ai_agent" AS PERMISSIVE FOR ALL TO PUBLIC USING ((tenant_id = (( SELECT current_setting('app.tenant_id'::text, true) AS current_setting))::uuid)) WITH CHECK ((tenant_id = (( SELECT current_setting('app.tenant_id'::text, true) AS current_setting))::uuid));
CREATE POLICY "tenant_isolation" ON hub."ai_agent_run" AS PERMISSIVE FOR ALL TO PUBLIC USING ((tenant_id = (( SELECT current_setting('app.tenant_id'::text, true) AS current_setting))::uuid)) WITH CHECK ((tenant_id = (( SELECT current_setting('app.tenant_id'::text, true) AS current_setting))::uuid));
CREATE POLICY "tenant_isolation" ON hub."ai_cost_ledger" AS PERMISSIVE FOR ALL TO PUBLIC USING ((tenant_id = (( SELECT current_setting('app.tenant_id'::text, true) AS current_setting))::uuid)) WITH CHECK ((tenant_id = (( SELECT current_setting('app.tenant_id'::text, true) AS current_setting))::uuid));
CREATE POLICY "tenant_isolation" ON hub."api_key" AS PERMISSIVE FOR ALL TO PUBLIC USING ((tenant_id = (( SELECT current_setting('app.tenant_id'::text, true) AS current_setting))::uuid)) WITH CHECK ((tenant_id = (( SELECT current_setting('app.tenant_id'::text, true) AS current_setting))::uuid));
CREATE POLICY "tenant_isolation" ON hub."api_rate_limit" AS PERMISSIVE FOR ALL TO PUBLIC USING ((tenant_id = (( SELECT current_setting('app.tenant_id'::text, true) AS current_setting))::uuid)) WITH CHECK ((tenant_id = (( SELECT current_setting('app.tenant_id'::text, true) AS current_setting))::uuid));
CREATE POLICY "tenant_isolation" ON hub."audit_log" AS PERMISSIVE FOR ALL TO PUBLIC USING ((tenant_id = (( SELECT current_setting('app.tenant_id'::text, true) AS current_setting))::uuid)) WITH CHECK ((tenant_id = (( SELECT current_setting('app.tenant_id'::text, true) AS current_setting))::uuid));
CREATE POLICY "_deny_api_by_default" ON hub."cron_heartbeat" AS PERMISSIVE FOR ALL TO "anon", "authenticated" USING (false) WITH CHECK (false);
CREATE POLICY "tenant_isolation" ON hub."document" AS PERMISSIVE FOR ALL TO PUBLIC USING ((tenant_id = (( SELECT current_setting('app.tenant_id'::text, true) AS current_setting))::uuid)) WITH CHECK ((tenant_id = (( SELECT current_setting('app.tenant_id'::text, true) AS current_setting))::uuid));
CREATE POLICY "tenant_isolation" ON hub."embedding" AS PERMISSIVE FOR ALL TO PUBLIC USING ((tenant_id = (( SELECT current_setting('app.tenant_id'::text, true) AS current_setting))::uuid)) WITH CHECK ((tenant_id = (( SELECT current_setting('app.tenant_id'::text, true) AS current_setting))::uuid));
CREATE POLICY "tenant_isolation" ON hub."itsm_asset" AS PERMISSIVE FOR ALL TO PUBLIC USING ((tenant_id = (( SELECT current_setting('app.tenant_id'::text, true) AS current_setting))::uuid)) WITH CHECK ((tenant_id = (( SELECT current_setting('app.tenant_id'::text, true) AS current_setting))::uuid));
CREATE POLICY "tenant_isolation" ON hub."itsm_comment" AS PERMISSIVE FOR ALL TO PUBLIC USING ((tenant_id = (( SELECT current_setting('app.tenant_id'::text, true) AS current_setting))::uuid)) WITH CHECK ((tenant_id = (( SELECT current_setting('app.tenant_id'::text, true) AS current_setting))::uuid));
CREATE POLICY "tenant_isolation" ON hub."itsm_ticket" AS PERMISSIVE FOR ALL TO PUBLIC USING ((tenant_id = (( SELECT current_setting('app.tenant_id'::text, true) AS current_setting))::uuid)) WITH CHECK ((tenant_id = (( SELECT current_setting('app.tenant_id'::text, true) AS current_setting))::uuid));
CREATE POLICY "tenant_isolation" ON hub."knowledge_source" AS PERMISSIVE FOR ALL TO PUBLIC USING ((tenant_id = (( SELECT current_setting('app.tenant_id'::text, true) AS current_setting))::uuid)) WITH CHECK ((tenant_id = (( SELECT current_setting('app.tenant_id'::text, true) AS current_setting))::uuid));
CREATE POLICY "tenant_isolation" ON hub."membership" AS PERMISSIVE FOR ALL TO PUBLIC USING ((tenant_id = (( SELECT current_setting('app.tenant_id'::text, true) AS current_setting))::uuid)) WITH CHECK ((tenant_id = (( SELECT current_setting('app.tenant_id'::text, true) AS current_setting))::uuid));
CREATE POLICY "_deny_api_by_default" ON hub."organization" AS PERMISSIVE FOR ALL TO "anon", "authenticated" USING (false) WITH CHECK (false);
CREATE POLICY "tenant_isolation" ON hub."organization_settings" AS PERMISSIVE FOR ALL TO PUBLIC USING ((tenant_id = (( SELECT current_setting('app.tenant_id'::text, true) AS current_setting))::uuid)) WITH CHECK ((tenant_id = (( SELECT current_setting('app.tenant_id'::text, true) AS current_setting))::uuid));
CREATE POLICY "tenant_isolation" ON hub."role" AS PERMISSIVE FOR ALL TO PUBLIC USING ((tenant_id = (( SELECT current_setting('app.tenant_id'::text, true) AS current_setting))::uuid)) WITH CHECK ((tenant_id = (( SELECT current_setting('app.tenant_id'::text, true) AS current_setting))::uuid));
CREATE POLICY "service_role_only" ON hub."session" AS PERMISSIVE FOR ALL TO PUBLIC USING (false);
CREATE POLICY "_deny_api_by_default" ON hub."user" AS PERMISSIVE FOR ALL TO "anon", "authenticated" USING (false) WITH CHECK (false);
CREATE POLICY "tenant_isolation" ON hub."workflow" AS PERMISSIVE FOR ALL TO PUBLIC USING ((tenant_id = (( SELECT current_setting('app.tenant_id'::text, true) AS current_setting))::uuid)) WITH CHECK ((tenant_id = (( SELECT current_setting('app.tenant_id'::text, true) AS current_setting))::uuid));
CREATE POLICY "tenant_isolation" ON hub."workflow_run" AS PERMISSIVE FOR ALL TO PUBLIC USING ((tenant_id = (( SELECT current_setting('app.tenant_id'::text, true) AS current_setting))::uuid)) WITH CHECK ((tenant_id = (( SELECT current_setting('app.tenant_id'::text, true) AS current_setting))::uuid));
GRANT DELETE, INSERT, SELECT, UPDATE ON TABLE hub."user" TO "authenticated";
GRANT DELETE, INSERT, SELECT, UPDATE ON TABLE hub."role" TO "authenticated";
GRANT DELETE, INSERT, SELECT, UPDATE ON TABLE hub."membership" TO "authenticated";
GRANT DELETE, INSERT, SELECT, UPDATE ON TABLE hub."organization" TO "authenticated";
GRANT SELECT ON TABLE hub."organization" TO "anon";
GRANT DELETE, INSERT, SELECT, UPDATE ON TABLE hub."itsm_asset" TO "authenticated";
GRANT SELECT, USAGE ON SEQUENCE hub."itsm_ticket_seq" TO "authenticated";
GRANT DELETE, INSERT, SELECT, UPDATE ON TABLE hub."itsm_comment" TO "authenticated";
GRANT DELETE, INSERT, SELECT, UPDATE ON TABLE hub."audit_log" TO "authenticated";
GRANT DELETE, INSERT, SELECT, UPDATE ON TABLE hub."ai_cost_ledger" TO "authenticated";
GRANT DELETE, INSERT, SELECT, UPDATE ON TABLE hub."itsm_ticket" TO "authenticated";
GRANT DELETE, INSERT, SELECT, UPDATE ON TABLE hub."embedding" TO "authenticated";
GRANT DELETE, INSERT, SELECT, UPDATE ON TABLE hub."workflow" TO "authenticated";
GRANT DELETE, INSERT, SELECT, UPDATE ON TABLE hub."workflow_run" TO "authenticated";
GRANT DELETE, INSERT, SELECT, UPDATE ON TABLE hub."cron_heartbeat" TO "authenticated";
GRANT DELETE, INSERT, SELECT, UPDATE ON TABLE hub."ai_agent" TO "authenticated";
GRANT DELETE, INSERT, SELECT, UPDATE ON TABLE hub."ai_agent_run" TO "authenticated";
GRANT DELETE, INSERT, SELECT, UPDATE ON TABLE hub."knowledge_source" TO "authenticated";
GRANT DELETE, INSERT, SELECT, UPDATE ON TABLE hub."document" TO "authenticated";
GRANT DELETE, INSERT, SELECT, UPDATE ON TABLE hub."organization_settings" TO "authenticated";
GRANT DELETE, INSERT, SELECT, UPDATE ON TABLE hub."api_key" TO "authenticated";
GRANT DELETE, INSERT, SELECT, UPDATE ON TABLE hub."api_rate_limit" TO "authenticated";
GRANT DELETE, INSERT, SELECT, UPDATE ON TABLE hub."account" TO "authenticated";
GRANT DELETE, INSERT, SELECT, UPDATE ON TABLE hub."session" TO "authenticated";
ALTER DEFAULT PRIVILEGES IN SCHEMA hub GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA hub GRANT SELECT, USAGE ON SEQUENCES TO authenticated;
COMMIT;
