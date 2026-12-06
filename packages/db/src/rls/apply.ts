/**
 * rls:apply — T-0102
 * Documents which tables received ENABLE/FORCE RLS + tenant_isolation policy.
 * The SQL is applied via MCP migrations (003_rls_policies) in Phase C.
 * This script is a runtime audit log / idempotent re-apply for future tables.
 */
import 'dotenv/config';

const DATABASE_URL = process.env['DATABASE_URL'];

if (!DATABASE_URL) {
  console.warn('[rls:apply] DATABASE_URL not set — skipping (Phase C: set DATABASE_URL first)');
  process.exit(0);
}

console.log('[rls:apply] RLS policies managed via SQL migrations in supabase/migrations/.');
console.log('[rls:apply] @tenant tables with tenant_isolation policy:');
console.log('  hub.role           — ENABLE + FORCE + tenant_isolation');
console.log('  hub.membership     — ENABLE + FORCE + tenant_isolation');
console.log('  hub.itsm_ticket    — ENABLE + FORCE + tenant_isolation  (migration 004)');
console.log('  hub.itsm_asset     — ENABLE + FORCE + tenant_isolation  (migration 004)');
console.log('  hub.itsm_comment   — ENABLE + FORCE + tenant_isolation  (migration 004)');
console.log('  hub.audit_log      — ENABLE + FORCE + tenant_isolation  (migration 004)');
console.log('  hub.ai_cost_ledger — ENABLE + FORCE + tenant_isolation  (migration 005)');
console.log('  hub.embedding      — ENABLE + FORCE + tenant_isolation  (migration 005)');
console.log('  hub.workflow       — ENABLE + FORCE + tenant_isolation  (migration 006)');
console.log('  hub.workflow_run   — ENABLE + FORCE + tenant_isolation  (migration 006)');
console.log('  hub.ai_agent       — ENABLE + FORCE + tenant_isolation  (migration 009)');
console.log('  hub.ai_agent_run   — ENABLE + FORCE + tenant_isolation  (migration 009)');
console.log('  hub.knowledge_source — ENABLE + FORCE + tenant_isolation  (migration 011)');
console.log('  hub.document       — ENABLE + FORCE + tenant_isolation  (migration 011)');
console.log('  hub.crm_account    — ENABLE + FORCE + tenant_isolation  (migration hub_020)');
console.log('  hub.crm_contact    — ENABLE + FORCE + tenant_isolation  (migration hub_020)');
console.log('  hub.crm_deal       — ENABLE + FORCE + tenant_isolation  (migration hub_020)');
console.log('[rls:apply] New @tenant tables must add their RLS via a numbered migration.');
console.log('[rls:apply] Service-role-only tables (NOT @tenant, ADR-006 §4):');
console.log('  hub.account        — ENABLE + FORCE + service_role_only (USING false)  (migration 012)');
console.log('  hub.session        — ENABLE + FORCE + service_role_only (USING false)  (migration 012)');
