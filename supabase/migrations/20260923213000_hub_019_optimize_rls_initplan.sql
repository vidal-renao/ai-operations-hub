-- 019_optimize_rls_initplan
-- Evaluate tenant context once per statement instead of once per row (Supabase advisor auth_rls_initplan).
DROP POLICY IF EXISTS tenant_isolation ON hub.role;
CREATE POLICY tenant_isolation ON hub.role
  USING (tenant_id = (SELECT current_setting('app.tenant_id', true))::uuid)
  WITH CHECK (tenant_id = (SELECT current_setting('app.tenant_id', true))::uuid);

DROP POLICY IF EXISTS tenant_isolation ON hub.membership;
CREATE POLICY tenant_isolation ON hub.membership
  USING (tenant_id = (SELECT current_setting('app.tenant_id', true))::uuid)
  WITH CHECK (tenant_id = (SELECT current_setting('app.tenant_id', true))::uuid);

DROP POLICY IF EXISTS tenant_isolation ON hub.itsm_asset;
CREATE POLICY tenant_isolation ON hub.itsm_asset
  USING (tenant_id = (SELECT current_setting('app.tenant_id', true))::uuid)
  WITH CHECK (tenant_id = (SELECT current_setting('app.tenant_id', true))::uuid);

DROP POLICY IF EXISTS tenant_isolation ON hub.itsm_ticket;
CREATE POLICY tenant_isolation ON hub.itsm_ticket
  USING (tenant_id = (SELECT current_setting('app.tenant_id', true))::uuid)
  WITH CHECK (tenant_id = (SELECT current_setting('app.tenant_id', true))::uuid);

DROP POLICY IF EXISTS tenant_isolation ON hub.itsm_comment;
CREATE POLICY tenant_isolation ON hub.itsm_comment
  USING (tenant_id = (SELECT current_setting('app.tenant_id', true))::uuid)
  WITH CHECK (tenant_id = (SELECT current_setting('app.tenant_id', true))::uuid);

DROP POLICY IF EXISTS tenant_isolation ON hub.audit_log;
CREATE POLICY tenant_isolation ON hub.audit_log
  USING (tenant_id = (SELECT current_setting('app.tenant_id', true))::uuid)
  WITH CHECK (tenant_id = (SELECT current_setting('app.tenant_id', true))::uuid);

DROP POLICY IF EXISTS tenant_isolation ON hub.ai_cost_ledger;
CREATE POLICY tenant_isolation ON hub.ai_cost_ledger
  USING (tenant_id = (SELECT current_setting('app.tenant_id', true))::uuid)
  WITH CHECK (tenant_id = (SELECT current_setting('app.tenant_id', true))::uuid);

DROP POLICY IF EXISTS tenant_isolation ON hub.embedding;
CREATE POLICY tenant_isolation ON hub.embedding
  USING (tenant_id = (SELECT current_setting('app.tenant_id', true))::uuid)
  WITH CHECK (tenant_id = (SELECT current_setting('app.tenant_id', true))::uuid);

DROP POLICY IF EXISTS tenant_isolation ON hub.workflow;
CREATE POLICY tenant_isolation ON hub.workflow
  USING (tenant_id = (SELECT current_setting('app.tenant_id', true))::uuid)
  WITH CHECK (tenant_id = (SELECT current_setting('app.tenant_id', true))::uuid);

DROP POLICY IF EXISTS tenant_isolation ON hub.workflow_run;
CREATE POLICY tenant_isolation ON hub.workflow_run
  USING (tenant_id = (SELECT current_setting('app.tenant_id', true))::uuid)
  WITH CHECK (tenant_id = (SELECT current_setting('app.tenant_id', true))::uuid);

DROP POLICY IF EXISTS tenant_isolation ON hub.ai_agent;
CREATE POLICY tenant_isolation ON hub.ai_agent
  USING (tenant_id = (SELECT current_setting('app.tenant_id', true))::uuid)
  WITH CHECK (tenant_id = (SELECT current_setting('app.tenant_id', true))::uuid);

DROP POLICY IF EXISTS tenant_isolation ON hub.ai_agent_run;
CREATE POLICY tenant_isolation ON hub.ai_agent_run
  USING (tenant_id = (SELECT current_setting('app.tenant_id', true))::uuid)
  WITH CHECK (tenant_id = (SELECT current_setting('app.tenant_id', true))::uuid);

DROP POLICY IF EXISTS tenant_isolation ON hub.knowledge_source;
CREATE POLICY tenant_isolation ON hub.knowledge_source
  USING (tenant_id = (SELECT current_setting('app.tenant_id', true))::uuid)
  WITH CHECK (tenant_id = (SELECT current_setting('app.tenant_id', true))::uuid);

DROP POLICY IF EXISTS tenant_isolation ON hub.document;
CREATE POLICY tenant_isolation ON hub.document
  USING (tenant_id = (SELECT current_setting('app.tenant_id', true))::uuid)
  WITH CHECK (tenant_id = (SELECT current_setting('app.tenant_id', true))::uuid);

DROP POLICY IF EXISTS tenant_isolation ON hub.organization_settings;
CREATE POLICY tenant_isolation ON hub.organization_settings
  USING (tenant_id = (SELECT current_setting('app.tenant_id', true))::uuid)
  WITH CHECK (tenant_id = (SELECT current_setting('app.tenant_id', true))::uuid);

DROP POLICY IF EXISTS tenant_isolation ON hub.api_key;
CREATE POLICY tenant_isolation ON hub.api_key
  USING (tenant_id = (SELECT current_setting('app.tenant_id', true))::uuid)
  WITH CHECK (tenant_id = (SELECT current_setting('app.tenant_id', true))::uuid);

DROP POLICY IF EXISTS tenant_isolation ON hub.api_rate_limit;
CREATE POLICY tenant_isolation ON hub.api_rate_limit
  USING (tenant_id = (SELECT current_setting('app.tenant_id', true))::uuid)
  WITH CHECK (tenant_id = (SELECT current_setting('app.tenant_id', true))::uuid);
