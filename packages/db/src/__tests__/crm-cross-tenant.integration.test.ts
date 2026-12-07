/**
 * CRM cross-tenant isolation against a real database (NFR-CRM-01, spec 0010 §6).
 *
 * Runs only when DATABASE_URL is set (local scratch DB or CI service container).
 * It never runs against the shared project unless DATABASE_URL points there, so
 * point it only at a disposable database. Every test runs in a transaction that is
 * rolled back, except the fixtures created in beforeAll, which are removed in afterAll.
 */
import { randomUUID } from 'node:crypto';
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  audit,
  createCrmAccount,
  createCrmContact,
  createCrmDeal,
  CrmReferenceNotFoundError,
  getCrmAccount,
  updateCrmAccount,
  withTenant,
} from '../index.js';
import type { CrmAccount, CrmContact, CrmDeal } from '../index.js';

const DATABASE_URL = process.env['DATABASE_URL'];
const describeDb = DATABASE_URL ? describe : describe.skip;

describeDb('CRM cross-tenant isolation (NFR-CRM-01) — real database', () => {
  let sql: ReturnType<typeof postgres>;
  let tenantA: string;
  let tenantB: string;
  let accountA: CrmAccount;
  let contactA: CrmContact;
  let dealA: CrmDeal;
  let accountB: CrmAccount;

  // Seeds run through the repositories as the connection owner (BYPASSRLS), which is
  // how the app writes. Reads that must respect RLS go through SET LOCAL ROLE below.
  beforeAll(async () => {
    // TLS follows the sslmode in DATABASE_URL; no certificate verification is forced here.
    sql = postgres(DATABASE_URL as string, { max: 2, prepare: false });
    const orgs = await sql<{ id: string }[]>`
      INSERT INTO hub.organization (name, slug, industry)
      VALUES ('itest A', ${`itest-a-${randomUUID()}`}, 'it'),
             ('itest B', ${`itest-b-${randomUUID()}`}, 'it')
      RETURNING id`;
    tenantA = orgs[0]!.id;
    tenantB = orgs[1]!.id;

    accountA = await withTenant(tenantA, (db) =>
      createCrmAccount(db, tenantA, { name: 'Account A' }));
    contactA = await withTenant(tenantA, (db) =>
      createCrmContact(db, tenantA, { firstName: 'Ada', lastName: 'A', accountId: accountA.id }));
    dealA = await withTenant(tenantA, (db) =>
      createCrmDeal(db, tenantA, {
        title: 'Deal A', accountId: accountA.id, contactId: contactA.id,
        stage: 'lead', amount: '100', currency: 'EUR',
      }));
    accountB = await withTenant(tenantB, (db) =>
      createCrmAccount(db, tenantB, { name: 'Account B' }));
  });

  afterAll(async () => {
    if (!sql) return;
    // Explicit order: deals reference accounts with ON DELETE RESTRICT.
    await sql`DELETE FROM hub.crm_deal WHERE tenant_id IN (${tenantA}, ${tenantB})`;
    await sql`DELETE FROM hub.crm_contact WHERE tenant_id IN (${tenantA}, ${tenantB})`;
    await sql`DELETE FROM hub.crm_account WHERE tenant_id IN (${tenantA}, ${tenantB})`;
    await sql`DELETE FROM hub.audit_log WHERE tenant_id IN (${tenantA}, ${tenantB})`;
    await sql`DELETE FROM hub.organization WHERE id IN (${tenantA}, ${tenantB})`;
    await sql.end({ timeout: 5 });
  });

  /** Runs fn as the `authenticated` role with app.tenant_id set, so RLS applies. Rolled back. */
  async function asTenantRole<T>(tenantId: string, fn: (tx: postgres.TransactionSql) => Promise<T>): Promise<T> {
    let result: T | undefined;
    await sql.begin(async (tx) => {
      await tx`SET LOCAL ROLE authenticated`;
      await tx`SELECT set_config('app.tenant_id', ${tenantId}, true)`;
      result = await fn(tx);
      throw new RollbackSignal();
    }).catch((err: unknown) => {
      if (!(err instanceof RollbackSignal)) throw err;
    });
    if (result === undefined) throw new Error('asTenantRole: no result produced');
    return result;
  }

  describe('row-level security (SQL)', () => {
    it('tenant B sees no crm_account row of tenant A, while tenant A sees its own', async () => {
      const asA = await asTenantRole(tenantA, (tx) =>
        tx<{ id: string }[]>`SELECT id FROM hub.crm_account WHERE id = ${accountA.id}`);
      const asB = await asTenantRole(tenantB, (tx) =>
        tx<{ id: string }[]>`SELECT id FROM hub.crm_account WHERE id = ${accountA.id}`);
      expect(asA).toHaveLength(1);
      expect(asB).toHaveLength(0);
    });

    it('tenant B cannot read crm_contact rows of tenant A', async () => {
      const asA = await asTenantRole(tenantA, (tx) =>
        tx<{ id: string }[]>`SELECT id FROM hub.crm_contact WHERE id = ${contactA.id}`);
      const asB = await asTenantRole(tenantB, (tx) =>
        tx<{ id: string }[]>`SELECT id FROM hub.crm_contact WHERE id = ${contactA.id}`);
      expect(asA).toHaveLength(1);
      expect(asB).toHaveLength(0);
    });

    it('tenant B cannot read crm_deal rows of tenant A', async () => {
      const asA = await asTenantRole(tenantA, (tx) =>
        tx<{ id: string }[]>`SELECT id FROM hub.crm_deal WHERE id = ${dealA.id}`);
      const asB = await asTenantRole(tenantB, (tx) =>
        tx<{ id: string }[]>`SELECT id FROM hub.crm_deal WHERE id = ${dealA.id}`);
      expect(asA).toHaveLength(1);
      expect(asB).toHaveLength(0);
    });

    it('tenant B cannot update a crm_deal of tenant A (USING filters the row)', async () => {
      const updated = await asTenantRole(tenantB, (tx) =>
        tx<{ id: string }[]>`UPDATE hub.crm_deal SET title = 'hacked' WHERE id = ${dealA.id} RETURNING id`);
      expect(updated).toHaveLength(0);
      const [row] = await sql<{ title: string }[]>`SELECT title FROM hub.crm_deal WHERE id = ${dealA.id}`;
      expect(row?.title).toBe('Deal A');
    });

    it('tenant B cannot insert a crm_deal with tenant A tenant_id (WITH CHECK)', async () => {
      await expect(asTenantRole(tenantB, (tx) =>
        tx`INSERT INTO hub.crm_deal (tenant_id, title, account_id, stage, amount, currency)
           VALUES (${tenantA}, 'forged', ${accountB.id}, 'lead', 1, 'EUR')`,
      )).rejects.toThrow(/row-level security/);
    });
  });

  describe('repositories (tenant scoping in code)', () => {
    it('tenant B cannot read or update a crm_account of tenant A through the repositories', async () => {
      const read = await withTenant(tenantB, (db) => getCrmAccount(db, tenantB, accountA.id));
      const updated = await withTenant(tenantB, (db) =>
        updateCrmAccount(db, tenantB, accountA.id, { name: 'hacked' }));
      expect(read).toBeNull();
      expect(updated).toBeNull();
      const stillA = await withTenant(tenantA, (db) => getCrmAccount(db, tenantA, accountA.id));
      expect(stillA?.name).toBe('Account A');
    });

    it('a contact referencing an account of another tenant is rejected', async () => {
      await expect(withTenant(tenantB, (db) =>
        createCrmContact(db, tenantB, { firstName: 'X', lastName: 'Y', accountId: accountA.id }),
      )).rejects.toBeInstanceOf(CrmReferenceNotFoundError);
    });

    it('a deal referencing an account or contact of another tenant is rejected', async () => {
      await expect(withTenant(tenantB, (db) =>
        createCrmDeal(db, tenantB, {
          title: 'cross', accountId: accountA.id, stage: 'lead', amount: '1', currency: 'EUR',
        }),
      )).rejects.toBeInstanceOf(CrmReferenceNotFoundError);

      await expect(withTenant(tenantB, (db) =>
        createCrmDeal(db, tenantB, {
          title: 'cross-contact', accountId: accountB.id, contactId: contactA.id,
          stage: 'lead', amount: '1', currency: 'EUR',
        }),
      )).rejects.toBeInstanceOf(CrmReferenceNotFoundError);
    });

    it('a rolled-back write leaves neither the row nor its audit_log entry behind', async () => {
      const name = `atomic-${randomUUID()}`;
      const entityId = `atomic-entity-${randomUUID()}`;
      await expect(withTenant(tenantA, async (db) => {
        await createCrmAccount(db, tenantA, { name });
        await audit(db, { tenantId: tenantA, action: 'crm_account.create', entityType: 'crm_account', entityId });
        throw new Error('forced rollback');
      })).rejects.toThrow('forced rollback');

      const [accounts] = await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM hub.crm_account WHERE name = ${name}`;
      const [logs] = await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM hub.audit_log WHERE entity_id = ${entityId}`;
      expect(accounts?.n).toBe(0);
      expect(logs?.n).toBe(0);
    });
  });
});

/** Internal control-flow signal used to roll back a test transaction. */
class RollbackSignal extends Error {}
