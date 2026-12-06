/**
 * db:seed — T-0107
 * Seeds 3 demo tenants (Hotel, IT/MSP, Legal) with industry-default active modules,
 * one Owner role, and one admin user per tenant.
 *
 * Idempotent: skips tenants/users that already exist (unique slug / email).
 */
// DATABASE_URL loaded via tsx --env-file-if-exists (local) or env secret (CI)
import { setDefaultResultOrder } from 'dns';
import postgres from 'postgres';
import { CRM_SEED_BY_SLUG, closeDateFromOffset, validateCrmSeed } from './seed-crm.js';

// Force IPv4: GitHub Actions runners resolve Supabase hosts to IPv6 which is unreachable.
setDefaultResultOrder('ipv4first');

const DATABASE_URL = process.env['DATABASE_URL'];

if (!DATABASE_URL) {
  console.error('[db:seed] DATABASE_URL is required. Set it in .env.local.');
  process.exit(1);
}

// prepare false: Supavisor transaction mode (6543) — no named prepared statements.
const sql = postgres(DATABASE_URL, { max: 1, prepare: false, ssl: { rejectUnauthorized: false } });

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

/**
 * Idempotent CRM demo data. Each row is inserted only if its natural key is
 * absent within the tenant (account: name, contact: email, deal: title);
 * references are resolved by natural key, never by hard-coded ids.
 */
async function seedCrm(tenantId: string, slug: string, tenantName: string): Promise<void> {
  const data = CRM_SEED_BY_SLUG[slug];
  if (!data) {
    console.log(`    · CRM: no demo data defined for ${slug}, skipped`);
    return;
  }
  const errors = validateCrmSeed(data);
  if (errors.length > 0) throw new Error(`Invalid CRM seed for ${slug}: ${errors.join('; ')}`);

  let accounts = 0;
  for (const a of data.accounts) {
    const rows = await sql<{ id: string }[]>`
      INSERT INTO hub.crm_account (tenant_id, name)
      SELECT ${tenantId}::uuid, ${a.name}::text
      WHERE NOT EXISTS (
        SELECT 1 FROM hub.crm_account WHERE tenant_id = ${tenantId}::uuid AND name = ${a.name}::text
      )
      RETURNING id
    `;
    accounts += rows.length;
  }

  let contacts = 0;
  for (const c of data.contacts) {
    const rows = await sql<{ id: string }[]>`
      INSERT INTO hub.crm_contact (tenant_id, first_name, last_name, email, account_id)
      SELECT ${tenantId}::uuid, ${c.firstName}::text, ${c.lastName}::text, ${c.email}::text,
        (SELECT id FROM hub.crm_account
          WHERE tenant_id = ${tenantId}::uuid AND name = ${c.accountName}::text)
      WHERE NOT EXISTS (
        SELECT 1 FROM hub.crm_contact WHERE tenant_id = ${tenantId}::uuid AND email = ${c.email}::text
      )
      RETURNING id
    `;
    contacts += rows.length;
  }

  let deals = 0;
  const today = new Date();
  for (const d of data.deals) {
    const closeDate = closeDateFromOffset(today, d.closeInDays);
    const rows = await sql<{ id: string }[]>`
      INSERT INTO hub.crm_deal
        (tenant_id, title, account_id, contact_id, stage, amount, currency, expected_close_date)
      SELECT ${tenantId}::uuid, ${d.title}::text, a.id,
        (SELECT id FROM hub.crm_contact
          WHERE tenant_id = ${tenantId}::uuid AND email = ${d.contactEmail}::text),
        ${d.stage}::text, ${d.amount}::numeric, ${d.currency}::text, ${closeDate}::date
      FROM hub.crm_account a
      WHERE a.tenant_id = ${tenantId}::uuid AND a.name = ${d.accountName}::text
        AND NOT EXISTS (
          SELECT 1 FROM hub.crm_deal WHERE tenant_id = ${tenantId}::uuid AND title = ${d.title}::text
        )
      RETURNING id
    `;
    deals += rows.length;
  }

  console.log(
    `    CRM ${tenantName}: inserted ${accounts}/${data.accounts.length} accounts, ` +
      `${contacts}/${data.contacts.length} contacts, ${deals}/${data.deals.length} deals ` +
      `(rest already present, skipped)`,
  );
}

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

    if (t.activeModules.some((m) => m === 'crm')) {
      await seedCrm(tenantId, t.slug, t.name);
    }
  }

  console.log('\n[db:seed] Done. 3 tenants seeded.\n');
}

seed()
  .catch((err: Error) => {
    console.error('[db:seed] Error:', err.message);
    process.exit(1);
  })
  .finally(() => sql.end());
