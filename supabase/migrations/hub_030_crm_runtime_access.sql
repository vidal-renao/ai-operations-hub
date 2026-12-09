-- Apply only after 023–029 on a restored backup and after verifying both
-- runtime/service connection roles. Keep the old CRM grants during transition.
BEGIN;

DO $preflight$
DECLARE
  runtime_oid oid;
BEGIN
  SELECT oid INTO runtime_oid FROM pg_catalog.pg_roles
    WHERE rolname = 'hub_crm_runtime' AND rolcanlogin
      AND NOT (rolsuper OR rolbypassrls OR rolcreaterole OR rolcreatedb OR rolreplication);
  IF runtime_oid IS NULL OR EXISTS (
    SELECT 1 FROM pg_catalog.pg_auth_members
    WHERE member = runtime_oid
  ) THEN
    RAISE EXCEPTION 'Provision a dedicated, unprivileged hub_crm_runtime login before applying CRM ACLs';
  END IF;
  IF has_schema_privilege('hub_crm_runtime', 'hub', 'CREATE') THEN
    RAISE EXCEPTION 'hub_crm_runtime must not have CREATE on hub';
  END IF;
END
$preflight$;

-- Revoke inherited grants on new sector tables. The three deployed CRM tables
-- retain their legacy grants until the old SHA is retired in another window.
REVOKE ALL ON TABLE
  hub.crm_task, hub.crm_document_link,
  hub.msp_settings, hub.msp_contract, hub.msp_quote, hub.msp_quote_line, hub.msp_maintenance,
  hub.real_estate_settings, hub.real_estate_property, hub.real_estate_prospect,
  hub.real_estate_visit, hub.real_estate_offer, hub.real_estate_operation,
  hub.hotel_settings, hub.hotel_guest, hub.hotel_room, hub.hotel_reservation
FROM PUBLIC, anon, authenticated;

-- Empty app.tenant_id on pooled connections must deny rows without a UUID cast error.
ALTER POLICY tenant_isolation ON hub.crm_account
  USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
ALTER POLICY tenant_isolation ON hub.crm_contact
  USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
ALTER POLICY tenant_isolation ON hub.crm_deal
  USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

REVOKE EXECUTE ON FUNCTION
  hub.hotel_guard_reservation(), hub.hotel_guard_policy(),
  hub.msp_check_ticket_customer(), hub.msp_check_asset_customer(), hub.msp_check_contract_customer()
FROM PUBLIC, anon, authenticated;

GRANT USAGE ON SCHEMA hub TO hub_crm_runtime;
GRANT SELECT, INSERT, UPDATE ON TABLE
  hub.crm_account, hub.crm_contact, hub.crm_deal, hub.crm_task, hub.crm_document_link,
  hub.msp_settings, hub.msp_contract, hub.msp_quote, hub.msp_quote_line, hub.msp_maintenance,
  hub.real_estate_settings, hub.real_estate_property, hub.real_estate_prospect,
  hub.real_estate_visit, hub.real_estate_offer, hub.real_estate_operation,
  hub.hotel_settings, hub.hotel_guest, hub.hotel_room, hub.hotel_reservation,
  hub.itsm_asset, hub.itsm_ticket
TO hub_crm_runtime;
GRANT DELETE ON hub.msp_quote_line, hub.crm_document_link TO hub_crm_runtime;
GRANT SELECT ON hub.role, hub.membership, hub.organization TO hub_crm_runtime;
GRANT SELECT (id, name, email) ON hub."user" TO hub_crm_runtime;
CREATE POLICY user_runtime_member_select ON hub."user"
  FOR SELECT TO hub_crm_runtime
  USING (EXISTS (
    SELECT 1 FROM hub.membership m
    WHERE m.user_id = hub."user".id
      AND m.tenant_id = (SELECT NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  ));
-- Dashboard reads workflow runs. Document confirmation atomically creates the
-- document, its processing workflow when missing, and the queued run.
GRANT SELECT, INSERT ON hub.audit_log, hub.itsm_comment TO hub_crm_runtime;
GRANT SELECT, INSERT, UPDATE ON
  hub.document, hub.workflow, hub.workflow_run, hub.ai_agent, hub.ai_agent_run,
  hub.knowledge_source, hub.organization_settings, hub.api_rate_limit,
  hub.ai_cost_ledger, hub.embedding
TO hub_crm_runtime;
GRANT DELETE ON hub.embedding TO hub_crm_runtime;
GRANT UPDATE (active_modules, updated_at) ON hub.organization TO hub_crm_runtime;
GRANT USAGE ON SEQUENCE hub.itsm_ticket_seq TO hub_crm_runtime;

-- Pg can retain an empty custom setting on a reused connection after a transaction.
-- Preserve the tenant predicate while making an empty context deny rows cleanly.
DO $tenant_policies$
DECLARE
  relation_name text;
BEGIN
  FOREACH relation_name IN ARRAY ARRAY[
    'ai_agent', 'ai_agent_run', 'ai_cost_ledger', 'api_key', 'api_rate_limit',
    'audit_log', 'document', 'embedding', 'itsm_asset', 'itsm_comment', 'itsm_ticket',
    'knowledge_source', 'membership', 'organization_settings', 'role', 'workflow', 'workflow_run'
  ]
  LOOP
    EXECUTE format(
      $policy$ALTER POLICY tenant_isolation ON hub.%I
        USING (tenant_id = (SELECT NULLIF(current_setting('app.tenant_id', true), '')::uuid))
        WITH CHECK (tenant_id = (SELECT NULLIF(current_setting('app.tenant_id', true), '')::uuid))$policy$,
      relation_name
    );
  END LOOP;
END
$tenant_policies$;

CREATE POLICY organization_runtime_select ON hub.organization
  FOR SELECT TO hub_crm_runtime
  USING (id = (SELECT NULLIF(current_setting('app.tenant_id', true), '')::uuid));
CREATE POLICY organization_runtime_update ON hub.organization
  FOR UPDATE TO hub_crm_runtime
  USING (id = (SELECT NULLIF(current_setting('app.tenant_id', true), '')::uuid))
  WITH CHECK (id = (SELECT NULLIF(current_setting('app.tenant_id', true), '')::uuid));

COMMIT;
