-- =============================================================================
-- AI Operations Hub — baseline de estructura del esquema `hub`
-- =============================================================================
-- Origen:      proyecto Supabase focgfmhgfmhmcbywwsej (eu-west-1), esquema hub
-- Fecha:       2026-12-06
-- Método:      consultas SELECT de solo lectura sobre pg_catalog
--              (pg_attribute, pg_constraint, pg_index, pg_policies, pg_proc,
--              pg_trigger, pg_class, pg_extension).
-- Alcance:     SOLO estructura. Sin datos, sin filas, sin secretos, sin
--              credenciales, sin objetos fuera del esquema `hub`
--              (no incluye pg_cron, pg_net ni otros objetos globales).
--
-- Uso previsto: levantar una base efímera (p. ej. servicio postgres:17 en
-- GitHub Actions) para tests de RLS, seed y E2E sin tocar la base compartida.
--
-- Estado: ESTE FICHERO ES UN SNAPSHOT, NO UNA MIGRACIÓN. No debe ejecutarse
-- sobre la base compartida. Las migraciones del repositorio (supabase/migrations)
-- no reflejan todavía el esquema vivo (ver MEMORY.md, riesgo de desincronización).
--
-- Orden: extensión -> esquema -> secuencia -> tablas -> claves foráneas ->
--        índices -> RLS -> políticas -> funciones -> triggers.
-- =============================================================================

-- Esquemas: `extensions` ya existe en Supabase; se crea para bases vacías (CI).
CREATE SCHEMA IF NOT EXISTS extensions;
CREATE SCHEMA IF NOT EXISTS hub;

CREATE EXTENSION IF NOT EXISTS vector WITH SCHEMA extensions;

SET search_path TO hub, extensions, public;

CREATE SEQUENCE IF NOT EXISTS hub.itsm_ticket_seq;

-- -----------------------------------------------------------------------------
-- Tablas
-- -----------------------------------------------------------------------------

CREATE TABLE hub.account (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  user_id uuid NOT NULL,
  type text NOT NULL,
  provider text NOT NULL,
  provider_account_id text NOT NULL,
  refresh_token text,
  access_token text,
  expires_at integer,
  token_type text,
  scope text,
  id_token text,
  session_state text,
  CONSTRAINT account_pkey PRIMARY KEY (id),
  CONSTRAINT account_provider_provider_account_id_key UNIQUE (provider, provider_account_id)
);

CREATE TABLE hub.ai_agent (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  tenant_id uuid NOT NULL,
  name text NOT NULL,
  specialty text,
  objective text,
  model text DEFAULT 'claude-haiku-4-5-20251001'::text NOT NULL,
  system_prompt text,
  tools jsonb DEFAULT '[]'::jsonb NOT NULL,
  knowledge_source_ids uuid[] DEFAULT '{}'::uuid[] NOT NULL,
  permissions text[] DEFAULT '{}'::text[] NOT NULL,
  channels jsonb DEFAULT '[]'::jsonb NOT NULL,
  status text DEFAULT 'draft'::text NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT ai_agent_pkey PRIMARY KEY (id)
);

CREATE TABLE hub.ai_agent_run (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  tenant_id uuid NOT NULL,
  agent_id uuid NOT NULL,
  input text NOT NULL,
  output text,
  status text DEFAULT 'succeeded'::text NOT NULL,
  steps jsonb DEFAULT '[]'::jsonb NOT NULL,
  prompt_tokens integer DEFAULT 0 NOT NULL,
  completion_tokens integer DEFAULT 0 NOT NULL,
  cost_usd double precision DEFAULT 0 NOT NULL,
  trace_id text,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT ai_agent_run_pkey PRIMARY KEY (id)
);

CREATE TABLE hub.ai_cost_ledger (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  tenant_id uuid NOT NULL,
  agent_id text DEFAULT 'copilot'::text NOT NULL,
  model text NOT NULL,
  prompt_tokens integer DEFAULT 0 NOT NULL,
  completion_tokens integer DEFAULT 0 NOT NULL,
  total_tokens integer DEFAULT 0 NOT NULL,
  estimated_cost_usd double precision DEFAULT 0 NOT NULL,
  cost_tag text NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT ai_cost_ledger_pkey PRIMARY KEY (id)
);

CREATE TABLE hub.api_key (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  tenant_id uuid NOT NULL,
  name text NOT NULL,
  key_prefix text NOT NULL,
  key_hash text NOT NULL,
  scopes text[] DEFAULT '{}'::text[] NOT NULL,
  status text DEFAULT 'active'::text NOT NULL,
  last_used_at timestamp with time zone,
  expires_at timestamp with time zone,
  created_by text NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT api_key_key_hash_key UNIQUE (key_hash),
  CONSTRAINT api_key_pkey PRIMARY KEY (id),
  CONSTRAINT api_key_status_check CHECK ((status = ANY (ARRAY['active'::text, 'revoked'::text])))
);

CREATE TABLE hub.api_rate_limit (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  tenant_id uuid NOT NULL,
  api_key_id uuid NOT NULL,
  window_start timestamp with time zone NOT NULL,
  request_count integer DEFAULT 0 NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT api_rate_limit_api_key_id_window_start_key UNIQUE (api_key_id, window_start),
  CONSTRAINT api_rate_limit_pkey PRIMARY KEY (id),
  CONSTRAINT api_rate_limit_request_count_check CHECK ((request_count >= 0))
);

CREATE TABLE hub.audit_log (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  tenant_id uuid NOT NULL,
  actor_id text,
  action text NOT NULL,
  entity_type text NOT NULL,
  entity_id text NOT NULL,
  payload jsonb,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT audit_log_pkey PRIMARY KEY (id)
);

CREATE TABLE hub.crm_account (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  tenant_id uuid NOT NULL,
  name text NOT NULL,
  industry text,
  website text,
  phone text,
  notes text,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT crm_account_pkey PRIMARY KEY (id)
);

CREATE TABLE hub.crm_contact (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  tenant_id uuid NOT NULL,
  first_name text NOT NULL,
  last_name text NOT NULL,
  email text,
  phone text,
  job_title text,
  account_id uuid,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT crm_contact_pkey PRIMARY KEY (id)
);

CREATE TABLE hub.crm_deal (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  tenant_id uuid NOT NULL,
  title text NOT NULL,
  account_id uuid NOT NULL,
  contact_id uuid,
  stage text DEFAULT 'lead'::text NOT NULL,
  amount numeric(14,2) DEFAULT 0 NOT NULL,
  currency text NOT NULL,
  expected_close_date date,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT crm_deal_amount_check CHECK (((amount >= (0)::numeric) AND (amount <= 999999999999.99))),
  CONSTRAINT crm_deal_currency_check CHECK ((currency ~ '^[A-Z]{3}$'::text)),
  CONSTRAINT crm_deal_pkey PRIMARY KEY (id),
  CONSTRAINT crm_deal_stage_check CHECK ((stage = ANY (ARRAY['lead'::text, 'qualified'::text, 'proposal'::text, 'negotiation'::text, 'won'::text, 'lost'::text])))
);

CREATE TABLE hub.cron_heartbeat (
  id integer DEFAULT 1 NOT NULL,
  last_tick_at timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT cron_heartbeat_id_check CHECK ((id = 1)),
  CONSTRAINT cron_heartbeat_pkey PRIMARY KEY (id)
);

CREATE TABLE hub.document (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  tenant_id uuid NOT NULL,
  source_id uuid,
  filename text NOT NULL,
  mime text NOT NULL,
  size_bytes integer DEFAULT 0 NOT NULL,
  storage_key text NOT NULL,
  doc_type text,
  extracted jsonb,
  status text DEFAULT 'uploaded'::text NOT NULL,
  error text,
  created_by text DEFAULT 'unknown'::text NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT document_pkey PRIMARY KEY (id)
);

CREATE TABLE hub.embedding (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  tenant_id uuid NOT NULL,
  source_type text NOT NULL,
  source_id text NOT NULL,
  content text NOT NULL,
  embedding vector(1024),
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  chunk_index integer DEFAULT 0 NOT NULL,
  CONSTRAINT embedding_pkey PRIMARY KEY (id),
  CONSTRAINT embedding_tenant_source_chunk_key UNIQUE (tenant_id, source_type, source_id, chunk_index)
);

CREATE TABLE hub.itsm_asset (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  tenant_id uuid NOT NULL,
  name text NOT NULL,
  type text DEFAULT 'other'::text NOT NULL,
  serial_number text,
  status text DEFAULT 'active'::text NOT NULL,
  assigned_to text,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  client_id text,
  attributes jsonb DEFAULT '{}'::jsonb NOT NULL,
  CONSTRAINT itsm_asset_pkey PRIMARY KEY (id)
);

CREATE TABLE hub.itsm_comment (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  tenant_id uuid NOT NULL,
  ticket_id uuid NOT NULL,
  author_id text DEFAULT 'system'::text NOT NULL,
  body text NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT itsm_comment_pkey PRIMARY KEY (id)
);

CREATE TABLE hub.itsm_ticket (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  tenant_id uuid NOT NULL,
  ticket_number text NOT NULL,
  title text NOT NULL,
  description text,
  status text DEFAULT 'open'::text NOT NULL,
  priority text DEFAULT 'medium'::text NOT NULL,
  assignee_id text,
  asset_id uuid,
  created_by text DEFAULT 'system'::text NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  sla_due_at timestamp with time zone,
  sla_breached_at timestamp with time zone,
  client_id text,
  source text DEFAULT 'portal'::text NOT NULL,
  CONSTRAINT itsm_ticket_pkey PRIMARY KEY (id),
  CONSTRAINT itsm_ticket_source_check CHECK ((source = ANY (ARRAY['portal'::text, 'email'::text, 'api'::text, 'workflow'::text])))
);

CREATE TABLE hub.knowledge_source (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  tenant_id uuid NOT NULL,
  type text NOT NULL,
  config jsonb DEFAULT '{}'::jsonb NOT NULL,
  sync_status text DEFAULT 'idle'::text NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT knowledge_source_pkey PRIMARY KEY (id)
);

CREATE TABLE hub.membership (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  tenant_id uuid NOT NULL,
  user_id uuid NOT NULL,
  role_id uuid,
  status text DEFAULT 'active'::text NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT membership_pkey PRIMARY KEY (id),
  CONSTRAINT membership_tenant_id_user_id_key UNIQUE (tenant_id, user_id)
);

CREATE TABLE hub.organization (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  name text NOT NULL,
  slug text NOT NULL,
  industry text NOT NULL,
  active_modules text[] DEFAULT '{}'::text[] NOT NULL,
  plan text DEFAULT 'starter'::text NOT NULL,
  status text DEFAULT 'active'::text NOT NULL,
  region text DEFAULT 'eu-central-1'::text NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT organization_pkey PRIMARY KEY (id),
  CONSTRAINT organization_slug_key UNIQUE (slug)
);

CREATE TABLE hub.organization_settings (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  tenant_id uuid NOT NULL,
  display_name text,
  support_email text,
  default_locale text DEFAULT 'en'::text NOT NULL,
  timezone text DEFAULT 'UTC'::text NOT NULL,
  allowed_email_domains text[] DEFAULT '{}'::text[] NOT NULL,
  ai_enabled boolean DEFAULT true NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT organization_settings_default_locale_check CHECK ((default_locale = ANY (ARRAY['en'::text, 'es'::text, 'de'::text]))),
  CONSTRAINT organization_settings_pkey PRIMARY KEY (id),
  CONSTRAINT organization_settings_tenant_id_key UNIQUE (tenant_id)
);

CREATE TABLE hub.role (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  tenant_id uuid NOT NULL,
  name text NOT NULL,
  permissions text[] DEFAULT '{}'::text[] NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT role_pkey PRIMARY KEY (id),
  CONSTRAINT role_tenant_id_name_key UNIQUE (tenant_id, name)
);

CREATE TABLE hub.session (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  user_id uuid NOT NULL,
  session_token text NOT NULL,
  expires_at timestamp with time zone NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT session_pkey PRIMARY KEY (id),
  CONSTRAINT session_session_token_key UNIQUE (session_token)
);

CREATE TABLE hub."user" (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  email text NOT NULL,
  name text,
  avatar_url text,
  locale text DEFAULT 'en'::text NOT NULL,
  sso_subject text,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  provider text,
  provider_account_id text,
  auth_user_id uuid,
  CONSTRAINT user_email_key UNIQUE (email),
  CONSTRAINT user_pkey PRIMARY KEY (id)
);

CREATE TABLE hub.workflow (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  tenant_id uuid NOT NULL,
  name text NOT NULL,
  description text,
  status text DEFAULT 'draft'::text NOT NULL,
  graph jsonb NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT workflow_pkey PRIMARY KEY (id)
);

CREATE TABLE hub.workflow_run (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  tenant_id uuid NOT NULL,
  workflow_id uuid NOT NULL,
  status text DEFAULT 'queued'::text NOT NULL,
  trigger_payload jsonb,
  steps jsonb DEFAULT '[]'::jsonb NOT NULL,
  error text,
  started_at timestamp with time zone,
  finished_at timestamp with time zone,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  attempts integer DEFAULT 0 NOT NULL,
  max_attempts integer DEFAULT 3 NOT NULL,
  next_retry_at timestamp with time zone,
  CONSTRAINT workflow_run_pkey PRIMARY KEY (id)
);

-- -----------------------------------------------------------------------------
-- Claves foráneas
-- -----------------------------------------------------------------------------

ALTER TABLE hub.account ADD CONSTRAINT account_user_id_fkey FOREIGN KEY (user_id) REFERENCES hub."user"(id) ON DELETE CASCADE;
ALTER TABLE hub.ai_agent ADD CONSTRAINT ai_agent_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES hub.organization(id) ON DELETE CASCADE;
ALTER TABLE hub.ai_agent_run ADD CONSTRAINT ai_agent_run_agent_id_fkey FOREIGN KEY (agent_id) REFERENCES hub.ai_agent(id) ON DELETE CASCADE;
ALTER TABLE hub.ai_agent_run ADD CONSTRAINT ai_agent_run_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES hub.organization(id) ON DELETE CASCADE;
ALTER TABLE hub.ai_cost_ledger ADD CONSTRAINT ai_cost_ledger_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES hub.organization(id) ON DELETE CASCADE;
ALTER TABLE hub.api_key ADD CONSTRAINT api_key_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES hub.organization(id) ON DELETE CASCADE;
ALTER TABLE hub.api_rate_limit ADD CONSTRAINT api_rate_limit_api_key_id_fkey FOREIGN KEY (api_key_id) REFERENCES hub.api_key(id) ON DELETE CASCADE;
ALTER TABLE hub.api_rate_limit ADD CONSTRAINT api_rate_limit_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES hub.organization(id) ON DELETE CASCADE;
ALTER TABLE hub.audit_log ADD CONSTRAINT audit_log_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES hub.organization(id) ON DELETE CASCADE;
ALTER TABLE hub.crm_account ADD CONSTRAINT crm_account_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES hub.organization(id) ON DELETE CASCADE;
ALTER TABLE hub.crm_contact ADD CONSTRAINT crm_contact_account_id_fkey FOREIGN KEY (account_id) REFERENCES hub.crm_account(id) ON DELETE SET NULL;
ALTER TABLE hub.crm_contact ADD CONSTRAINT crm_contact_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES hub.organization(id) ON DELETE CASCADE;
ALTER TABLE hub.crm_deal ADD CONSTRAINT crm_deal_account_id_fkey FOREIGN KEY (account_id) REFERENCES hub.crm_account(id) ON DELETE RESTRICT;
ALTER TABLE hub.crm_deal ADD CONSTRAINT crm_deal_contact_id_fkey FOREIGN KEY (contact_id) REFERENCES hub.crm_contact(id) ON DELETE SET NULL;
ALTER TABLE hub.crm_deal ADD CONSTRAINT crm_deal_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES hub.organization(id) ON DELETE CASCADE;
ALTER TABLE hub.document ADD CONSTRAINT document_source_id_fkey FOREIGN KEY (source_id) REFERENCES hub.knowledge_source(id) ON DELETE SET NULL;
ALTER TABLE hub.document ADD CONSTRAINT document_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES hub.organization(id) ON DELETE CASCADE;
ALTER TABLE hub.embedding ADD CONSTRAINT embedding_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES hub.organization(id) ON DELETE CASCADE;
ALTER TABLE hub.itsm_asset ADD CONSTRAINT itsm_asset_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES hub.organization(id) ON DELETE CASCADE;
ALTER TABLE hub.itsm_comment ADD CONSTRAINT itsm_comment_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES hub.organization(id) ON DELETE CASCADE;
ALTER TABLE hub.itsm_comment ADD CONSTRAINT itsm_comment_ticket_id_fkey FOREIGN KEY (ticket_id) REFERENCES hub.itsm_ticket(id) ON DELETE CASCADE;
ALTER TABLE hub.itsm_ticket ADD CONSTRAINT itsm_ticket_asset_id_fkey FOREIGN KEY (asset_id) REFERENCES hub.itsm_asset(id) ON DELETE SET NULL;
ALTER TABLE hub.itsm_ticket ADD CONSTRAINT itsm_ticket_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES hub.organization(id) ON DELETE CASCADE;
ALTER TABLE hub.knowledge_source ADD CONSTRAINT knowledge_source_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES hub.organization(id) ON DELETE CASCADE;
ALTER TABLE hub.membership ADD CONSTRAINT membership_role_id_fkey FOREIGN KEY (role_id) REFERENCES hub.role(id) ON DELETE SET NULL;
ALTER TABLE hub.membership ADD CONSTRAINT membership_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES hub.organization(id) ON DELETE CASCADE;
ALTER TABLE hub.membership ADD CONSTRAINT membership_user_id_fkey FOREIGN KEY (user_id) REFERENCES hub."user"(id) ON DELETE CASCADE;
ALTER TABLE hub.organization_settings ADD CONSTRAINT organization_settings_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES hub.organization(id) ON DELETE CASCADE;
ALTER TABLE hub.role ADD CONSTRAINT role_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES hub.organization(id) ON DELETE CASCADE;
ALTER TABLE hub.session ADD CONSTRAINT session_user_id_fkey FOREIGN KEY (user_id) REFERENCES hub."user"(id) ON DELETE CASCADE;
ALTER TABLE hub.workflow ADD CONSTRAINT workflow_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES hub.organization(id) ON DELETE CASCADE;
ALTER TABLE hub.workflow_run ADD CONSTRAINT workflow_run_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES hub.organization(id) ON DELETE CASCADE;
ALTER TABLE hub.workflow_run ADD CONSTRAINT workflow_run_workflow_id_fkey FOREIGN KEY (workflow_id) REFERENCES hub.workflow(id) ON DELETE CASCADE;

-- -----------------------------------------------------------------------------
-- Índices (no vinculados a restricciones PK/UNIQUE)
-- -----------------------------------------------------------------------------

CREATE INDEX account_user_idx ON hub.account USING btree (user_id);
CREATE INDEX ai_agent_tenant_idx ON hub.ai_agent USING btree (tenant_id);
CREATE INDEX ai_agent_run_agent_idx ON hub.ai_agent_run USING btree (agent_id, created_at DESC);
CREATE INDEX ai_agent_run_tenant_idx ON hub.ai_agent_run USING btree (tenant_id);
CREATE INDEX ai_cost_ledger_tenant_created_idx ON hub.ai_cost_ledger USING btree (tenant_id, created_at DESC);
CREATE INDEX idx_api_key_prefix ON hub.api_key USING btree (key_prefix);
CREATE INDEX idx_api_key_tenant_status ON hub.api_key USING btree (tenant_id, status);
CREATE INDEX idx_api_rate_limit_tenant_window ON hub.api_rate_limit USING btree (tenant_id, window_start DESC);
CREATE INDEX audit_log_tenant_entity ON hub.audit_log USING btree (tenant_id, entity_type, entity_id);
CREATE INDEX crm_account_tenant_idx ON hub.crm_account USING btree (tenant_id);
CREATE INDEX crm_contact_account_idx ON hub.crm_contact USING btree (account_id);
CREATE INDEX crm_contact_tenant_idx ON hub.crm_contact USING btree (tenant_id);
CREATE INDEX crm_deal_account_idx ON hub.crm_deal USING btree (account_id);
CREATE INDEX crm_deal_contact_idx ON hub.crm_deal USING btree (contact_id) WHERE (contact_id IS NOT NULL);
CREATE INDEX crm_deal_tenant_idx ON hub.crm_deal USING btree (tenant_id);
CREATE INDEX document_tenant_idx ON hub.document USING btree (tenant_id);
CREATE INDEX document_tenant_status_idx ON hub.document USING btree (tenant_id, status);
CREATE INDEX idx_document_source_id ON hub.document USING btree (source_id) WHERE (source_id IS NOT NULL);
CREATE INDEX embedding_hnsw_idx ON hub.embedding USING hnsw (embedding vector_cosine_ops);
CREATE INDEX idx_itsm_asset_tenant_client ON hub.itsm_asset USING btree (tenant_id, client_id) WHERE (client_id IS NOT NULL);
CREATE INDEX idx_itsm_comment_tenant_id ON hub.itsm_comment USING btree (tenant_id);
CREATE INDEX itsm_comment_ticket ON hub.itsm_comment USING btree (ticket_id);
CREATE INDEX idx_itsm_ticket_asset_id ON hub.itsm_ticket USING btree (asset_id) WHERE (asset_id IS NOT NULL);
CREATE INDEX idx_itsm_ticket_tenant_client ON hub.itsm_ticket USING btree (tenant_id, client_id) WHERE (client_id IS NOT NULL);
CREATE INDEX idx_itsm_ticket_tenant_sla_due ON hub.itsm_ticket USING btree (tenant_id, sla_due_at) WHERE ((sla_due_at IS NOT NULL) AND (sla_breached_at IS NULL));
CREATE INDEX itsm_ticket_tenant_priority ON hub.itsm_ticket USING btree (tenant_id, priority);
CREATE INDEX itsm_ticket_tenant_status ON hub.itsm_ticket USING btree (tenant_id, status);
CREATE INDEX knowledge_source_tenant_idx ON hub.knowledge_source USING btree (tenant_id);
CREATE INDEX idx_membership_role_id ON hub.membership USING btree (role_id) WHERE (role_id IS NOT NULL);
CREATE INDEX idx_membership_tenant ON hub.membership USING btree (tenant_id);
CREATE INDEX idx_membership_user ON hub.membership USING btree (user_id);
CREATE INDEX idx_organization_settings_tenant ON hub.organization_settings USING btree (tenant_id);
CREATE INDEX idx_role_tenant ON hub.role USING btree (tenant_id);
CREATE INDEX session_user_idx ON hub.session USING btree (user_id);
CREATE UNIQUE INDEX hub_user_auth_user_id_uniq ON hub."user" USING btree (auth_user_id) WHERE (auth_user_id IS NOT NULL);
CREATE UNIQUE INDEX user_provider_account_key ON hub."user" USING btree (provider, provider_account_id) WHERE ((provider IS NOT NULL) AND (provider_account_id IS NOT NULL));
CREATE INDEX workflow_tenant_idx ON hub.workflow USING btree (tenant_id);
CREATE INDEX workflow_run_queued_idx ON hub.workflow_run USING btree (created_at) WHERE (status = 'queued'::text);
CREATE INDEX workflow_run_tenant_idx ON hub.workflow_run USING btree (tenant_id);
CREATE INDEX workflow_run_wf_idx ON hub.workflow_run USING btree (workflow_id, created_at DESC);

-- -----------------------------------------------------------------------------
-- Row Level Security
-- -----------------------------------------------------------------------------
-- Nota: cron_heartbeat, organization y "user" tienen RLS activa sin FORCE.
-- Esto se reproduce tal cual está en el proyecto vivo. Revisar en OQ-015/RLS.

ALTER TABLE hub.account ENABLE ROW LEVEL SECURITY;
ALTER TABLE hub.account FORCE ROW LEVEL SECURITY;
ALTER TABLE hub.ai_agent ENABLE ROW LEVEL SECURITY;
ALTER TABLE hub.ai_agent FORCE ROW LEVEL SECURITY;
ALTER TABLE hub.ai_agent_run ENABLE ROW LEVEL SECURITY;
ALTER TABLE hub.ai_agent_run FORCE ROW LEVEL SECURITY;
ALTER TABLE hub.ai_cost_ledger ENABLE ROW LEVEL SECURITY;
ALTER TABLE hub.ai_cost_ledger FORCE ROW LEVEL SECURITY;
ALTER TABLE hub.api_key ENABLE ROW LEVEL SECURITY;
ALTER TABLE hub.api_key FORCE ROW LEVEL SECURITY;
ALTER TABLE hub.api_rate_limit ENABLE ROW LEVEL SECURITY;
ALTER TABLE hub.api_rate_limit FORCE ROW LEVEL SECURITY;
ALTER TABLE hub.audit_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE hub.audit_log FORCE ROW LEVEL SECURITY;
ALTER TABLE hub.crm_account ENABLE ROW LEVEL SECURITY;
ALTER TABLE hub.crm_account FORCE ROW LEVEL SECURITY;
ALTER TABLE hub.crm_contact ENABLE ROW LEVEL SECURITY;
ALTER TABLE hub.crm_contact FORCE ROW LEVEL SECURITY;
ALTER TABLE hub.crm_deal ENABLE ROW LEVEL SECURITY;
ALTER TABLE hub.crm_deal FORCE ROW LEVEL SECURITY;
ALTER TABLE hub.cron_heartbeat ENABLE ROW LEVEL SECURITY;
ALTER TABLE hub.document ENABLE ROW LEVEL SECURITY;
ALTER TABLE hub.document FORCE ROW LEVEL SECURITY;
ALTER TABLE hub.embedding ENABLE ROW LEVEL SECURITY;
ALTER TABLE hub.embedding FORCE ROW LEVEL SECURITY;
ALTER TABLE hub.itsm_asset ENABLE ROW LEVEL SECURITY;
ALTER TABLE hub.itsm_asset FORCE ROW LEVEL SECURITY;
ALTER TABLE hub.itsm_comment ENABLE ROW LEVEL SECURITY;
ALTER TABLE hub.itsm_comment FORCE ROW LEVEL SECURITY;
ALTER TABLE hub.itsm_ticket ENABLE ROW LEVEL SECURITY;
ALTER TABLE hub.itsm_ticket FORCE ROW LEVEL SECURITY;
ALTER TABLE hub.knowledge_source ENABLE ROW LEVEL SECURITY;
ALTER TABLE hub.knowledge_source FORCE ROW LEVEL SECURITY;
ALTER TABLE hub.membership ENABLE ROW LEVEL SECURITY;
ALTER TABLE hub.membership FORCE ROW LEVEL SECURITY;
ALTER TABLE hub.organization ENABLE ROW LEVEL SECURITY;
ALTER TABLE hub.organization_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE hub.organization_settings FORCE ROW LEVEL SECURITY;
ALTER TABLE hub.role ENABLE ROW LEVEL SECURITY;
ALTER TABLE hub.role FORCE ROW LEVEL SECURITY;
ALTER TABLE hub.session ENABLE ROW LEVEL SECURITY;
ALTER TABLE hub.session FORCE ROW LEVEL SECURITY;
ALTER TABLE hub."user" ENABLE ROW LEVEL SECURITY;
ALTER TABLE hub.workflow ENABLE ROW LEVEL SECURITY;
ALTER TABLE hub.workflow FORCE ROW LEVEL SECURITY;
ALTER TABLE hub.workflow_run ENABLE ROW LEVEL SECURITY;
ALTER TABLE hub.workflow_run FORCE ROW LEVEL SECURITY;

-- -----------------------------------------------------------------------------
-- Políticas
-- -----------------------------------------------------------------------------
-- tenant_isolation: aislamiento por app.tenant_id (patrón SELECT para initplan).

CREATE POLICY tenant_isolation ON hub.ai_agent AS PERMISSIVE FOR ALL TO public USING ((tenant_id = ((SELECT current_setting('app.tenant_id'::text, true) AS current_setting))::uuid)) WITH CHECK ((tenant_id = ((SELECT current_setting('app.tenant_id'::text, true) AS current_setting))::uuid));
CREATE POLICY tenant_isolation ON hub.ai_agent_run AS PERMISSIVE FOR ALL TO public USING ((tenant_id = ((SELECT current_setting('app.tenant_id'::text, true) AS current_setting))::uuid)) WITH CHECK ((tenant_id = ((SELECT current_setting('app.tenant_id'::text, true) AS current_setting))::uuid));
CREATE POLICY tenant_isolation ON hub.ai_cost_ledger AS PERMISSIVE FOR ALL TO public USING ((tenant_id = ((SELECT current_setting('app.tenant_id'::text, true) AS current_setting))::uuid)) WITH CHECK ((tenant_id = ((SELECT current_setting('app.tenant_id'::text, true) AS current_setting))::uuid));
CREATE POLICY tenant_isolation ON hub.api_key AS PERMISSIVE FOR ALL TO public USING ((tenant_id = ((SELECT current_setting('app.tenant_id'::text, true) AS current_setting))::uuid)) WITH CHECK ((tenant_id = ((SELECT current_setting('app.tenant_id'::text, true) AS current_setting))::uuid));
CREATE POLICY tenant_isolation ON hub.api_rate_limit AS PERMISSIVE FOR ALL TO public USING ((tenant_id = ((SELECT current_setting('app.tenant_id'::text, true) AS current_setting))::uuid)) WITH CHECK ((tenant_id = ((SELECT current_setting('app.tenant_id'::text, true) AS current_setting))::uuid));
CREATE POLICY tenant_isolation ON hub.audit_log AS PERMISSIVE FOR ALL TO public USING ((tenant_id = ((SELECT current_setting('app.tenant_id'::text, true) AS current_setting))::uuid)) WITH CHECK ((tenant_id = ((SELECT current_setting('app.tenant_id'::text, true) AS current_setting))::uuid));
CREATE POLICY tenant_isolation ON hub.crm_account AS PERMISSIVE FOR ALL TO public USING ((tenant_id = ((SELECT current_setting('app.tenant_id'::text, true) AS current_setting))::uuid)) WITH CHECK ((tenant_id = ((SELECT current_setting('app.tenant_id'::text, true) AS current_setting))::uuid));
CREATE POLICY tenant_isolation ON hub.crm_contact AS PERMISSIVE FOR ALL TO public USING ((tenant_id = ((SELECT current_setting('app.tenant_id'::text, true) AS current_setting))::uuid)) WITH CHECK ((tenant_id = ((SELECT current_setting('app.tenant_id'::text, true) AS current_setting))::uuid));
CREATE POLICY tenant_isolation ON hub.crm_deal AS PERMISSIVE FOR ALL TO public USING ((tenant_id = ((SELECT current_setting('app.tenant_id'::text, true) AS current_setting))::uuid)) WITH CHECK ((tenant_id = ((SELECT current_setting('app.tenant_id'::text, true) AS current_setting))::uuid));
CREATE POLICY tenant_isolation ON hub.document AS PERMISSIVE FOR ALL TO public USING ((tenant_id = ((SELECT current_setting('app.tenant_id'::text, true) AS current_setting))::uuid)) WITH CHECK ((tenant_id = ((SELECT current_setting('app.tenant_id'::text, true) AS current_setting))::uuid));
CREATE POLICY tenant_isolation ON hub.embedding AS PERMISSIVE FOR ALL TO public USING ((tenant_id = ((SELECT current_setting('app.tenant_id'::text, true) AS current_setting))::uuid)) WITH CHECK ((tenant_id = ((SELECT current_setting('app.tenant_id'::text, true) AS current_setting))::uuid));
CREATE POLICY tenant_isolation ON hub.itsm_asset AS PERMISSIVE FOR ALL TO public USING ((tenant_id = ((SELECT current_setting('app.tenant_id'::text, true) AS current_setting))::uuid)) WITH CHECK ((tenant_id = ((SELECT current_setting('app.tenant_id'::text, true) AS current_setting))::uuid));
CREATE POLICY tenant_isolation ON hub.itsm_comment AS PERMISSIVE FOR ALL TO public USING ((tenant_id = ((SELECT current_setting('app.tenant_id'::text, true) AS current_setting))::uuid)) WITH CHECK ((tenant_id = ((SELECT current_setting('app.tenant_id'::text, true) AS current_setting))::uuid));
CREATE POLICY tenant_isolation ON hub.itsm_ticket AS PERMISSIVE FOR ALL TO public USING ((tenant_id = ((SELECT current_setting('app.tenant_id'::text, true) AS current_setting))::uuid)) WITH CHECK ((tenant_id = ((SELECT current_setting('app.tenant_id'::text, true) AS current_setting))::uuid));
CREATE POLICY tenant_isolation ON hub.knowledge_source AS PERMISSIVE FOR ALL TO public USING ((tenant_id = ((SELECT current_setting('app.tenant_id'::text, true) AS current_setting))::uuid)) WITH CHECK ((tenant_id = ((SELECT current_setting('app.tenant_id'::text, true) AS current_setting))::uuid));
CREATE POLICY tenant_isolation ON hub.membership AS PERMISSIVE FOR ALL TO public USING ((tenant_id = ((SELECT current_setting('app.tenant_id'::text, true) AS current_setting))::uuid)) WITH CHECK ((tenant_id = ((SELECT current_setting('app.tenant_id'::text, true) AS current_setting))::uuid));
CREATE POLICY tenant_isolation ON hub.organization_settings AS PERMISSIVE FOR ALL TO public USING ((tenant_id = ((SELECT current_setting('app.tenant_id'::text, true) AS current_setting))::uuid)) WITH CHECK ((tenant_id = ((SELECT current_setting('app.tenant_id'::text, true) AS current_setting))::uuid));
CREATE POLICY tenant_isolation ON hub.role AS PERMISSIVE FOR ALL TO public USING ((tenant_id = ((SELECT current_setting('app.tenant_id'::text, true) AS current_setting))::uuid)) WITH CHECK ((tenant_id = ((SELECT current_setting('app.tenant_id'::text, true) AS current_setting))::uuid));
CREATE POLICY tenant_isolation ON hub.workflow AS PERMISSIVE FOR ALL TO public USING ((tenant_id = ((SELECT current_setting('app.tenant_id'::text, true) AS current_setting))::uuid)) WITH CHECK ((tenant_id = ((SELECT current_setting('app.tenant_id'::text, true) AS current_setting))::uuid));
CREATE POLICY tenant_isolation ON hub.workflow_run AS PERMISSIVE FOR ALL TO public USING ((tenant_id = ((SELECT current_setting('app.tenant_id'::text, true) AS current_setting))::uuid)) WITH CHECK ((tenant_id = ((SELECT current_setting('app.tenant_id'::text, true) AS current_setting))::uuid));

-- service_role_only: denegación por defecto (USING false) en tablas de sesión y cuenta.
CREATE POLICY service_role_only ON hub.account AS PERMISSIVE FOR ALL TO public USING (false);
CREATE POLICY service_role_only ON hub.session AS PERMISSIVE FOR ALL TO public USING (false);

-- _deny_api_by_default: bloquea anon/authenticated en tablas sin acceso directo de API.
CREATE POLICY _deny_api_by_default ON hub.cron_heartbeat AS PERMISSIVE FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);
CREATE POLICY _deny_api_by_default ON hub.organization AS PERMISSIVE FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);
CREATE POLICY _deny_api_by_default ON hub."user" AS PERMISSIVE FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);

-- -----------------------------------------------------------------------------
-- Funciones
-- -----------------------------------------------------------------------------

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

-- -----------------------------------------------------------------------------
-- Privilegios (ACL) — reproducen el proyecto vivo
-- -----------------------------------------------------------------------------
-- authenticated: DML sobre todas las tablas; la RLS es la barrera real.
-- anon: solo SELECT en organization, y la política _deny_api_by_default lo deniega.
-- HALLAZGO: ese SELECT para anon sobra (mínimo privilegio). Pendiente de decisión.

GRANT USAGE ON SCHEMA hub TO anon, authenticated, service_role;

GRANT SELECT, INSERT, UPDATE, DELETE ON hub.account, hub.ai_agent, hub.ai_agent_run, hub.ai_cost_ledger, hub.api_key, hub.api_rate_limit, hub.audit_log, hub.crm_account, hub.crm_contact, hub.crm_deal, hub.cron_heartbeat, hub.document, hub.embedding, hub.itsm_asset, hub.itsm_comment, hub.itsm_ticket, hub.knowledge_source, hub.membership, hub.organization, hub.organization_settings, hub.role, hub.session, hub."user", hub.workflow, hub.workflow_run TO authenticated;

GRANT SELECT ON hub.organization TO anon;

-- -----------------------------------------------------------------------------
-- Triggers
-- -----------------------------------------------------------------------------

CREATE TRIGGER trg_ticket_number BEFORE INSERT ON hub.itsm_ticket FOR EACH ROW EXECUTE FUNCTION hub.set_ticket_number();
