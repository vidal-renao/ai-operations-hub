/**
 * db:seed — T-0107
 * Seeds 3 demo tenants (Hotel, IT/MSP, Legal) with industry-default active modules,
 * one Owner role, and one admin user per tenant.
 *
 * Idempotent: skips tenants/users that already exist (unique slug / email).
 */
// DATABASE_URL loaded via tsx --env-file-if-exists (local) or env secret (CI)
import { sslOptionFor } from './ssl.js';
import { setDefaultResultOrder } from 'dns';
import postgres from 'postgres';
import {
  CRM_SEED_BY_SLUG,
  closeDateFromOffset,
  formatCrmSeedError,
  formatCrmSummary,
  missingReferenceMessage,
  validateCrmSeed,
} from './seed-crm.js';
import type { CrmCounts, CrmEntity } from './seed-crm.js';
import { ITSM_SEED } from './seed-itsm.js';

// Force IPv4: GitHub Actions runners resolve Supabase hosts to IPv6 which is unreachable.
setDefaultResultOrder('ipv4first');

const DATABASE_URL = process.env['DATABASE_URL'];

if (!DATABASE_URL) {
  console.error('[db:seed] DATABASE_URL is required. Set it in .env.local.');
  process.exit(1);
}

// prepare false: Supavisor transaction mode (6543) — no named prepared statements.
const sql = postgres(DATABASE_URL, { max: 1, prepare: false, ssl: sslOptionFor(DATABASE_URL) });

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
 *
 * Runs in one transaction per tenant, serialised by an advisory lock. The DB has
 * no unique index on these keys (OQ-015), so lookups are deterministic scalar
 * subqueries (ORDER BY created_at, id LIMIT 1) and an insert that yields 0 rows
 * must be explained by an existing row, otherwise the seed fails (no silent skips).
 */
async function seedCrm(tenantId: string, slug: string, tenantName: string): Promise<void> {
  const data = CRM_SEED_BY_SLUG[slug];
  if (!data) {
    console.log(`    · CRM: no demo data defined for ${slug}, skipped`);
    return;
  }
  const errors = validateCrmSeed(data);
  if (errors.length > 0) throw new Error(`Invalid CRM seed for ${slug}: ${errors.join('; ')}`);

  const counts: CrmCounts = {
    accounts: { inserted: 0, present: 0, total: data.accounts.length },
    contacts: { inserted: 0, present: 0, total: data.contacts.length },
    deals: { inserted: 0, present: 0, total: data.deals.length },
  };
  let entity: CrmEntity = 'account';
  let key = '';

  try {
    await sql.begin(async (tx) => {
      await tx`SELECT pg_advisory_xact_lock(hashtext('hub.seed_crm:' || ${tenantId}::text))`;
      await tx`SELECT set_config('app.tenant_id', ${tenantId}::text, true)`;

      for (const a of data.accounts) {
        entity = 'account';
        key = a.name;
        const rows = await tx<{ id: string }[]>`
          INSERT INTO hub.crm_account (tenant_id, name, industry, website, phone)
          SELECT ${tenantId}::uuid, ${a.name}::text, ${a.industry}::text, ${a.website}::text, ${a.phone}::text
          WHERE NOT EXISTS (
            SELECT 1 FROM hub.crm_account WHERE tenant_id = ${tenantId}::uuid AND name = ${a.name}::text
          )
          RETURNING id
        `;
        if (rows.length > 0) {
          counts.accounts.inserted += 1;
        } else {
          const found = await tx<{ id: string }[]>`
            SELECT id FROM hub.crm_account
            WHERE tenant_id = ${tenantId}::uuid AND name = ${a.name}::text LIMIT 1
          `;
          if (found.length === 0) throw new Error('insert returned 0 rows and the row does not exist');
          // Fill only empty fields: never overwrite data edited through the CRM.
          await tx`
            UPDATE hub.crm_account
            SET industry = coalesce(industry, ${a.industry}::text),
                website  = coalesce(website, ${a.website}::text),
                phone    = coalesce(phone, ${a.phone}::text)
            WHERE id = ${found[0]!.id}::uuid
              AND (industry IS NULL OR website IS NULL OR phone IS NULL)
          `;
          counts.accounts.present += 1;
        }
      }

      for (const c of data.contacts) {
        entity = 'contact';
        key = c.email;
        const rows = await tx<{ id: string }[]>`
          INSERT INTO hub.crm_contact (tenant_id, first_name, last_name, email, account_id)
          SELECT ${tenantId}::uuid, ${c.firstName}::text, ${c.lastName}::text, ${c.email}::text,
            (SELECT id FROM hub.crm_account
              WHERE tenant_id = ${tenantId}::uuid AND name = ${c.accountName}::text
              ORDER BY created_at, id LIMIT 1)
          WHERE NOT EXISTS (
            SELECT 1 FROM hub.crm_contact WHERE tenant_id = ${tenantId}::uuid AND email = ${c.email}::text
          )
          AND (
            ${c.accountName}::text IS NULL
            OR EXISTS (
              SELECT 1 FROM hub.crm_account
              WHERE tenant_id = ${tenantId}::uuid AND name = ${c.accountName}::text
            )
          )
          RETURNING id
        `;
        if (rows.length > 0) {
          counts.contacts.inserted += 1;
        } else {
          const found = await tx<{ id: string }[]>`
            SELECT id FROM hub.crm_contact
            WHERE tenant_id = ${tenantId}::uuid AND email = ${c.email}::text LIMIT 1
          `;
          if (found.length > 0) {
            counts.contacts.present += 1;
          } else {
            throw new Error(
              missingReferenceMessage(slug, 'account', c.accountName ?? '', 'contact', c.email),
            );
          }
        }
      }

      const today = new Date();
      for (const d of data.deals) {
        entity = 'deal';
        key = d.title;
        const closeDate = closeDateFromOffset(today, d.closeInDays);
        const rows = await tx<{ id: string }[]>`
          INSERT INTO hub.crm_deal
            (tenant_id, title, account_id, contact_id, stage, amount, currency, expected_close_date)
          SELECT ${tenantId}::uuid, ${d.title}::text,
            (SELECT id FROM hub.crm_account
              WHERE tenant_id = ${tenantId}::uuid AND name = ${d.accountName}::text
              ORDER BY created_at, id LIMIT 1),
            (SELECT id FROM hub.crm_contact
              WHERE tenant_id = ${tenantId}::uuid AND email = ${d.contactEmail}::text
              ORDER BY created_at, id LIMIT 1),
            ${d.stage}::text, ${d.amount}::numeric, ${d.currency}::text, ${closeDate}::date
          WHERE EXISTS (
              SELECT 1 FROM hub.crm_account
              WHERE tenant_id = ${tenantId}::uuid AND name = ${d.accountName}::text
            )
            AND (
              ${d.contactEmail}::text IS NULL
              OR EXISTS (
                SELECT 1 FROM hub.crm_contact
                WHERE tenant_id = ${tenantId}::uuid AND email = ${d.contactEmail}::text
              )
            )
            AND NOT EXISTS (
              SELECT 1 FROM hub.crm_deal WHERE tenant_id = ${tenantId}::uuid AND title = ${d.title}::text
            )
          RETURNING id
        `;
        if (rows.length > 0) {
          counts.deals.inserted += 1;
        } else {
          const found = await tx<{ id: string }[]>`
            SELECT id FROM hub.crm_deal
            WHERE tenant_id = ${tenantId}::uuid AND title = ${d.title}::text LIMIT 1
          `;
          if (found.length > 0) {
            counts.deals.present += 1;
          } else {
            const accountFound = await tx<{ id: string }[]>`
              SELECT id FROM hub.crm_account
              WHERE tenant_id = ${tenantId}::uuid AND name = ${d.accountName}::text LIMIT 1
            `;
            throw new Error(
              accountFound.length === 0
                ? missingReferenceMessage(slug, 'account', d.accountName, 'deal', d.title)
                : missingReferenceMessage(slug, 'contact', d.contactEmail ?? '', 'deal', d.title),
            );
          }
        }
      }
    });
  } catch (err) {
    throw new Error(formatCrmSeedError(slug, entity, key, err));
  }

  console.log(`    ${formatCrmSummary(tenantName, counts)}`);
}

async function seedItsm(tenantId: string): Promise<{ assets: number; tickets: number }> {
  let assets = 0;
  let tickets = 0;
  await sql.begin(async (tx) => {
    await tx`SELECT pg_advisory_xact_lock(hashtext('hub.seed_itsm:' || ${tenantId}::text))`;
    await tx`SELECT set_config('app.tenant_id', ${tenantId}::text, true)`;
    for (const a of ITSM_SEED.assets) {
      const rows = await tx<{ id: string }[]>`
        INSERT INTO hub.itsm_asset (tenant_id, name, type, serial_number, status, assigned_to)
        SELECT ${tenantId}::uuid, ${a.name}::text, ${a.type}::text, ${a.serialNumber}::text, ${a.status}::text, ${a.assignedTo}::text
        WHERE NOT EXISTS (SELECT 1 FROM hub.itsm_asset WHERE tenant_id = ${tenantId}::uuid AND name = ${a.name}::text)
        RETURNING id`;
      assets += rows.length;
    }
    for (const t of ITSM_SEED.tickets) {
      const rows = await tx<{ id: string }[]>`
        INSERT INTO hub.itsm_ticket (tenant_id, title, description, status, priority, created_by)
        SELECT ${tenantId}::uuid, ${t.title}::text, ${t.description}::text, ${t.status}::text, ${t.priority}::text, 'seed'
        WHERE NOT EXISTS (SELECT 1 FROM hub.itsm_ticket WHERE tenant_id = ${tenantId}::uuid AND title = ${t.title}::text)
        RETURNING id`;
      tickets += rows.length;
    }
  });
  return { assets, tickets };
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

    if (t.activeModules.some((m) => m === 'itsm')) {
      const r = await seedItsm(tenantId);
      console.log(`    ITSM ${t.name}: inserted ${r.assets} assets, ${r.tickets} tickets (existing rows left untouched)`);
    }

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
