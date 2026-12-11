/**
 * rls-check — T-0104 (OQ-001 RESOLVED in Phase C)
 *
 * Hard-fail (process.exit 1) when:
 *   - DATABASE_URL or DATABASE_SERVICE_URL is missing
 *   - Any @tenant table in hub.* is missing ENABLE or FORCE RLS
 *   - Any @tenant table is missing the tenant_isolation policy
 *   - Cross-tenant red-team read returns > 0 rows
 *
 * Schema and fixture checks use the explicit service connection. The red-team uses
 * the actual runtime role, first proves own-tenant visibility, then attempts a
 * tenant-A read in tenant-B context. The cross-tenant read must return 0 rows.
 */
// Database URLs are loaded via tsx --env-file-if-exists (local) or CI secrets.
import { setDefaultResultOrder } from 'dns';
import { getSql, getServiceSql } from '../client.js';

// Force IPv4: GitHub Actions runners resolve Supabase hosts to IPv6 which is unreachable.
setDefaultResultOrder('ipv4first');

const SCHEMA = 'hub';
const TENANT_TABLES = [
  'role', 'membership',
  'crm_account', 'crm_contact', 'crm_deal', 'crm_task', 'crm_document_link',
  'msp_settings', 'msp_contract', 'msp_quote', 'msp_quote_line',
  'real_estate_settings', 'real_estate_property', 'real_estate_prospect',
  'real_estate_visit', 'real_estate_offer', 'real_estate_operation',
  'hotel_settings', 'hotel_guest', 'hotel_room', 'hotel_reservation',
  'msp_maintenance',
  'itsm_ticket', 'itsm_asset', 'itsm_comment', 'audit_log',
  'ai_cost_ledger', 'embedding',
  'workflow', 'workflow_run',
  'ai_agent', 'ai_agent_run',
  'knowledge_source', 'document',
  'crm_account', 'crm_contact', 'crm_deal',
] as const;

/**
 * NOT `@tenant` (T-0105, ADR-006 §4) — a session/account belongs to a user, not a
 * single tenant. RLS is enabled for defense in depth but the applicable policy is
 * `service_role_only` (`USING (false)`), not `tenant_isolation`. Asserted separately
 * so these never get miscounted as tables "missing tenant isolation".
 */
const SERVICE_ROLE_ONLY_TABLES = ['account', 'session'] as const;

const missingVariables = ['DATABASE_URL', 'DATABASE_SERVICE_URL'].filter((name) => !process.env[name]);
if (missingVariables.length > 0) {
  console.error(`[rls-check] Required configuration missing: ${missingVariables.join(', ')}.`);
  process.exit(1);
}

const sql = getServiceSql();
const runtimeSql = getSql();

let failed = false;

function fail(msg: string): void {
  console.error(`  ✗ ${msg}`);
  failed = true;
}

function pass(msg: string): void {
  console.log(`  ✓ ${msg}`);
}

async function checkSchema(): Promise<void> {
  console.log('\n[schema check]');

  for (const table of TENANT_TABLES) {
    const rows = await sql<{ relrowsecurity: boolean; relforcerowsecurity: boolean }[]>`
      SELECT relrowsecurity, relforcerowsecurity
      FROM   pg_catalog.pg_class c
      JOIN   pg_catalog.pg_namespace n ON n.oid = c.relnamespace
      WHERE  n.nspname = ${SCHEMA}
      AND    c.relname = ${table}
    `;

    if (rows.length === 0) {
      fail(`hub.${table} — table not found (run migrations first)`);
      continue;
    }

    const row = rows[0]!;
    if (!row.relrowsecurity) {
      fail(`hub.${table} — ENABLE ROW LEVEL SECURITY is OFF`);
    } else if (!row.relforcerowsecurity) {
      fail(`hub.${table} — FORCE ROW LEVEL SECURITY is OFF`);
    } else {
      pass(`hub.${table} — ENABLE + FORCE RLS`);
    }

    const policies = await sql<{ policyname: string }[]>`
      SELECT policyname
      FROM   pg_catalog.pg_policies
      WHERE  schemaname = ${SCHEMA}
      AND    tablename  = ${table}
      AND    policyname = 'tenant_isolation'
    `;

    if (policies.length === 0) {
      fail(`hub.${table} — tenant_isolation policy missing`);
    } else {
      pass(`hub.${table} — tenant_isolation policy present`);
    }
  }
}

async function checkServiceRoleOnly(): Promise<void> {
  console.log('\n[service-role-only tables — not @tenant]');

  for (const table of SERVICE_ROLE_ONLY_TABLES) {
    const rows = await sql<{ relrowsecurity: boolean; relforcerowsecurity: boolean }[]>`
      SELECT relrowsecurity, relforcerowsecurity
      FROM   pg_catalog.pg_class c
      JOIN   pg_catalog.pg_namespace n ON n.oid = c.relnamespace
      WHERE  n.nspname = ${SCHEMA}
      AND    c.relname = ${table}
    `;

    if (rows.length === 0) {
      fail(`hub.${table} — table not found (run migrations first)`);
      continue;
    }

    const row = rows[0]!;
    if (!row.relrowsecurity || !row.relforcerowsecurity) {
      fail(`hub.${table} — ENABLE + FORCE RLS required even for service-role-only tables`);
    } else {
      pass(`hub.${table} — ENABLE + FORCE RLS`);
    }

    const policies = await sql<{ policyname: string; qual: string | null }[]>`
      SELECT policyname, qual::text
      FROM   pg_catalog.pg_policies
      WHERE  schemaname = ${SCHEMA}
      AND    tablename  = ${table}
      AND    policyname = 'service_role_only'
    `;

    if (policies.length === 0) {
      fail(`hub.${table} — service_role_only policy missing`);
    } else if (policies[0]!.qual !== 'false') {
      fail(`hub.${table} — service_role_only policy does not deny-all (expected USING (false))`);
    } else {
      pass(`hub.${table} — service_role_only policy present (USING (false))`);
    }
  }
}

async function crossTenantRedTeam(): Promise<void> {
  console.log('\n[cross-tenant red-team]');

  const orgs = await sql<{ id: string }[]>`
    SELECT id FROM hub.organization ORDER BY created_at LIMIT 2
  `;

  if (orgs.length < 2) {
    fail('Need ≥ 2 tenants for cross-tenant test. Run: pnpm db:seed');
    return;
  }

  const tenantA = orgs[0]!.id;
  const tenantB = orgs[1]!.id;

  // Verify tenant A actually has roles (proves seed ran, not an empty-table false-pass)
  const countRows = await sql<{ count: string }[]>`
    SELECT count(*)::text AS count FROM hub.role WHERE tenant_id = ${tenantA}
  `;
  const countA = countRows[0]?.count ?? '0';

  if (parseInt(countA) === 0) {
    fail('Tenant A has 0 roles — seed data missing. Run: pnpm db:seed');
    return;
  }

  pass(`Tenant A confirmed: ${countA} role(s) exist in hub.role`);

  // Use the application's real connection, without switching to another role.
  const { visible, leaked } = await runtimeSql.begin(async (tx) => {
    const roles = await tx<{ rolsuper: boolean; rolbypassrls: boolean }[]>`
      SELECT rolsuper, rolbypassrls FROM pg_catalog.pg_roles WHERE rolname = current_user
    `;
    const role = roles[0];
    if (roles.length !== 1 || role?.rolsuper !== false || role.rolbypassrls !== false) {
      throw new Error('DATABASE_URL must use a verified role without SUPERUSER or BYPASSRLS.');
    }

    await tx`SELECT set_config('app.tenant_id', ${tenantA}, true)`;
    const visible = await tx<{ count: string }[]>`
      SELECT count(*)::text AS count FROM hub.role WHERE tenant_id = ${tenantA}
    `;
    await tx`SELECT set_config('app.tenant_id', ${tenantB}, true)`;
    const leaked = await tx<{ id: string }[]>`
      SELECT id FROM hub.role WHERE tenant_id = ${tenantA} LIMIT 1
    `;
    return { visible, leaked };
  });

  if (Number(visible[0]?.count ?? 0) <= 0) {
    fail('Runtime role cannot read its own tenant roles — check grants, RLS and seed data.');
    return;
  }
  pass('Runtime role can read its own tenant roles');

  if (leaked.length > 0) {
    fail(
      `CROSS-TENANT LEAK: tenant-B can read ${leaked.length} row(s) from tenant-A! ` +
        'RLS is not working correctly.',
    );
  } else {
    pass(`Cross-tenant red-team: 0 rows returned from tenant-A in tenant-B context`);
  }
}

async function main(): Promise<void> {
  console.log('rls-check — verifying hub.* @tenant tables\n');

  try {
    await checkSchema();
    await checkServiceRoleOnly();
    await crossTenantRedTeam();
  } finally {
    await Promise.all([sql.end(), runtimeSql.end()]);
  }

  if (failed) {
    console.error('\n✗ rls-check FAILED — fix the issues above before merging\n');
    process.exitCode = 1;
    return;
  }

  console.log('\n✓ rls-check passed — all @tenant tables isolated correctly\n');
}

main().catch((err: Error) => {
  console.error('rls-check crashed:', err.message);
  process.exitCode = 1;
});
