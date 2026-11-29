/**
 * db:seed — T-0107
 * Seeds 3 demo tenants (Hotel, IT/MSP, Legal) with industry-default active modules,
 * one Owner role, and one admin user per tenant.
 *
 * Idempotent: skips tenants/users that already exist (unique slug / email).
 */
// DATABASE_SERVICE_URL loaded via tsx --env-file-if-exists (local) or CI secret.
import { setDefaultResultOrder } from 'dns';
import { getServiceSql } from './client.js';

// Force IPv4: GitHub Actions runners resolve Supabase hosts to IPv6 which is unreachable.
setDefaultResultOrder('ipv4first');

if (!process.env['DATABASE_SERVICE_URL']) {
  console.error('[db:seed] DATABASE_SERVICE_URL is required. Set it in .env.local.');
  process.exit(1);
}

const sql = getServiceSql();

const TENANTS = [
  {
    name: 'Grand Vista Hotel',
    slug: 'grand-vista-hotel',
    industry: 'hotel',
    plan: 'growth',
    activeModules: ['hotel', 'crm', 'finance', 'knowledge', 'ai_agents', 'automation'],
    adminEmail: 'admin@grandvista.demo',
    adminName: 'Laura Meier',
    ownerPermissions: ['*'],
    adminPermissions: [
      'hotel.*', 'crm.*', 'finance.read', 'knowledge.*', 'ai_agents.read', 'automation.read',
    ],
  },
  {
    name: 'NovaTech IT/MSP',
    slug: 'novatech-msp',
    industry: 'it_msp',
    plan: 'growth',
    activeModules: ['itsm', 'crm', 'documents', 'knowledge', 'ai_agents', 'automation'],
    adminEmail: 'admin@novatech.demo',
    adminName: 'Marco Rüst',
    ownerPermissions: ['*'],
    adminPermissions: [
      'itsm.*', 'crm.*', 'documents.*', 'knowledge.*', 'ai_agents.read', 'automation.read',
    ],
  },
  {
    name: 'Lex & Partners Legal',
    slug: 'lex-partners-legal',
    industry: 'legal',
    plan: 'starter',
    activeModules: ['legal', 'crm', 'documents', 'finance', 'knowledge', 'ai_agents'],
    adminEmail: 'admin@lexpartners.demo',
    adminName: 'Sophie Brunner',
    ownerPermissions: ['*'],
    adminPermissions: [
      'legal.*', 'crm.*', 'documents.*', 'finance.read', 'knowledge.*', 'ai_agents.read',
    ],
  },
] as const;

async function seed(): Promise<void> {
  console.log('[db:seed] Seeding 3 demo tenants...\n');

  for (const t of TENANTS) {
    // Upsert organization
    const [org] = await sql<{ id: string }[]>`
      INSERT INTO hub.organization (name, slug, industry, active_modules, plan)
      VALUES (${t.name}, ${t.slug}, ${t.industry}, ${t.activeModules as unknown as string[]}, ${t.plan})
      ON CONFLICT (slug) DO UPDATE
        SET name = EXCLUDED.name,
            active_modules = EXCLUDED.active_modules,
            updated_at = now()
      RETURNING id
    `;

    if (!org) throw new Error(`Failed to upsert org: ${t.slug}`);
    const tenantId = org.id;

    // Upsert admin user (global table — no RLS)
    const [adminUser] = await sql<{ id: string }[]>`
      INSERT INTO hub."user" (email, name, locale)
      VALUES (${t.adminEmail}, ${t.adminName}, 'en')
      ON CONFLICT (email) DO UPDATE SET name = EXCLUDED.name, updated_at = now()
      RETURNING id
    `;

    if (!adminUser) throw new Error(`Failed to upsert user: ${t.adminEmail}`);
    const userId = adminUser.id;

    // Upsert Owner role (as postgres/superuser — RLS not active for this user)
    const [ownerRole] = await sql<{ id: string }[]>`
      INSERT INTO hub.role (tenant_id, name, permissions)
      VALUES (${tenantId}, 'Owner', ${t.ownerPermissions as unknown as string[]})
      ON CONFLICT (tenant_id, name) DO UPDATE
        SET permissions = EXCLUDED.permissions, updated_at = now()
      RETURNING id
    `;

    // Upsert Admin role
    await sql`
      INSERT INTO hub.role (tenant_id, name, permissions)
      VALUES (${tenantId}, 'Admin', ${t.adminPermissions as unknown as string[]})
      ON CONFLICT (tenant_id, name) DO UPDATE
        SET permissions = EXCLUDED.permissions, updated_at = now()
    `;

    // Upsert membership (admin user → Owner role)
    await sql`
      INSERT INTO hub.membership (tenant_id, user_id, role_id, status)
      VALUES (${tenantId}, ${userId}, ${ownerRole!.id}, 'active')
      ON CONFLICT (tenant_id, user_id) DO UPDATE
        SET role_id = EXCLUDED.role_id, updated_at = now()
    `;

    console.log(`  ✓ ${t.name} (${tenantId.slice(0, 8)}…) — ${t.activeModules.length} modules`);
  }

  console.log('\n[db:seed] Done. 3 tenants seeded.\n');
}

async function main(): Promise<void> {
  try {
    await seed();
  } finally {
    await sql.end();
  }
}

main().catch((err: Error) => {
  console.error('[db:seed] Error:', err.message);
  process.exitCode = 1;
});
