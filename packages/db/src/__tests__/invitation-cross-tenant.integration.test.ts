/**
 * hub.invitation — RLS, constraints and indexes against a real database (spec 0011 §2, NFR-INV-01).
 * Runs only when DATABASE_URL is set; use a disposable database.
 */
import { randomUUID } from 'node:crypto';
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const DATABASE_URL = process.env['DATABASE_URL'];
const describeDb = DATABASE_URL ? describe : describe.skip;

describeDb('hub.invitation — tenant isolation and constraints (real database)', () => {
  let sql: ReturnType<typeof postgres>;
  let tenantA: string;
  let tenantB: string;
  let roleA: string;
  let invA: string;
  const emailA = `invitee-${randomUUID()}@test.local`;

  /** Runs fn as the `authenticated` role (RLS applies) with app.tenant_id set. Always rolled back. */
  async function asTenantRole<T>(tenantId: string, fn: (tx: postgres.TransactionSql) => Promise<T>): Promise<T> {
    let result!: T;
    await sql.begin(async (tx) => {
      await tx`SET LOCAL ROLE authenticated`;
      await tx`SELECT set_config('app.tenant_id', ${tenantId}, true)`;
      result = await fn(tx);
      throw new Error('__rollback__');
    }).catch((e: unknown) => {
      if (!(e instanceof Error) || e.message !== '__rollback__') throw e;
    });
    return result;
  }

  beforeAll(async () => {
    sql = postgres(DATABASE_URL as string, { max: 2, prepare: false });
    const orgs = await sql<{ id: string }[]>`
      INSERT INTO hub.organization (name, slug, industry)
      VALUES ('inv A', ${`inv-a-${randomUUID()}`}, 'it'), ('inv B', ${`inv-b-${randomUUID()}`}, 'it')
      RETURNING id`;
    tenantA = orgs[0]!.id;
    tenantB = orgs[1]!.id;
    const [r] = await sql<{ id: string }[]>`
      INSERT INTO hub.role (tenant_id, name, permissions) VALUES (${tenantA}, 'Admin', ${['crm.record.view']}) RETURNING id`;
    roleA = r!.id;
    const [i] = await sql<{ id: string }[]>`
      INSERT INTO hub.invitation (tenant_id, email, role_id, expires_at)
      VALUES (${tenantA}, ${emailA}, ${roleA}, now() + interval '7 days') RETURNING id`;
    invA = i!.id;
  });

  afterAll(async () => {
    await sql`DELETE FROM hub.organization WHERE id IN (${tenantA}, ${tenantB})`;
    await sql.end();
  });

  describe('RLS (authenticated role, no BYPASSRLS)', () => {
    it('tenant A sees its invitation; tenant B sees nothing', async () => {
      const asA = await asTenantRole(tenantA, (tx) => tx`SELECT id FROM hub.invitation WHERE id = ${invA}`);
      const asB = await asTenantRole(tenantB, (tx) => tx`SELECT id FROM hub.invitation WHERE id = ${invA}`);
      expect(asA).toHaveLength(1);
      expect(asB).toHaveLength(0);
    });

    it('tenant B cannot update or delete an invitation of tenant A', async () => {
      const upd = await asTenantRole(tenantB, (tx) => tx`UPDATE hub.invitation SET status = 'revoked' WHERE id = ${invA} RETURNING id`);
      const del = await asTenantRole(tenantB, (tx) => tx`DELETE FROM hub.invitation WHERE id = ${invA} RETURNING id`);
      expect(upd).toHaveLength(0);
      expect(del).toHaveLength(0);
      const [row] = await sql<{ status: string }[]>`SELECT status FROM hub.invitation WHERE id = ${invA}`;
      expect(row?.status).toBe('pending');
    });

    it('tenant B cannot insert an invitation with tenant A tenant_id (WITH CHECK)', async () => {
      await expect(asTenantRole(tenantB, (tx) => tx`
        INSERT INTO hub.invitation (tenant_id, email, expires_at)
        VALUES (${tenantA}, 'forged@test.local', now() + interval '1 day')`,
      )).rejects.toThrow(/row-level security/);
    });

    it('with no tenant set the role sees nothing', async () => {
      let rows: readonly object[] = [];
      await sql.begin(async (tx) => {
        await tx`SET LOCAL ROLE authenticated`;
        rows = await tx`SELECT id FROM hub.invitation`;
        throw new Error('__rollback__');
      }).catch(() => undefined);
      expect(rows).toHaveLength(0);
    });
  });

  describe('constraints', () => {
    const future = () => sql`now() + interval '1 day'`;

    it('only one pending invitation per (tenant, email), case already normalised', async () => {
      await expect(sql`
        INSERT INTO hub.invitation (tenant_id, email, expires_at) VALUES (${tenantA}, ${emailA}, ${future()})`,
      ).rejects.toThrow(/duplicate key|unique/i);
    });

    it('the same email can be pending in another tenant, and again after the first is revoked', async () => {
      await sql`INSERT INTO hub.invitation (tenant_id, email, expires_at) VALUES (${tenantB}, ${emailA}, ${future()})`;
      await sql`UPDATE hub.invitation SET status = 'revoked' WHERE id = ${invA}`;
      await sql`INSERT INTO hub.invitation (tenant_id, email, expires_at) VALUES (${tenantA}, ${emailA}, ${future()})`;
      const pending = await sql`SELECT id FROM hub.invitation WHERE tenant_id = ${tenantA} AND email = ${emailA} AND status = 'pending'`;
      expect(pending).toHaveLength(1);
    });

    it('rejects an unknown status, a non-lowercase email and a malformed tid', async () => {
      await expect(sql`INSERT INTO hub.invitation (tenant_id, email, status, expires_at) VALUES (${tenantA}, 'a1@test.local', 'bogus', ${future()})`).rejects.toThrow(/check/i);
      await expect(sql`INSERT INTO hub.invitation (tenant_id, email, expires_at) VALUES (${tenantA}, 'Upper@Test.Local', ${future()})`).rejects.toThrow(/check/i);
      await expect(sql`INSERT INTO hub.invitation (tenant_id, email, expected_entra_tid, expires_at) VALUES (${tenantA}, 'a2@test.local', 'not-a-uuid', ${future()})`).rejects.toThrow();
    });

    it('deleting the role keeps the invitation but clears role_id (acceptance must then fail closed)', async () => {
      const [r] = await sql<{ id: string }[]>`INSERT INTO hub.role (tenant_id, name, permissions) VALUES (${tenantA}, 'Temp', ${[]}) RETURNING id`;
      const [i] = await sql<{ id: string }[]>`INSERT INTO hub.invitation (tenant_id, email, role_id, expires_at) VALUES (${tenantA}, 'a3@test.local', ${r!.id}, ${future()}) RETURNING id`;
      await sql`DELETE FROM hub.role WHERE id = ${r!.id}`;
      const [row] = await sql<{ role_id: string | null }[]>`SELECT role_id FROM hub.invitation WHERE id = ${i!.id}`;
      expect(row?.role_id).toBeNull();
    });

    it('deleting the tenant removes its invitations (ON DELETE CASCADE)', async () => {
      const [o] = await sql<{ id: string }[]>`INSERT INTO hub.organization (name, slug, industry) VALUES ('inv C', ${`inv-c-${randomUUID()}`}, 'it') RETURNING id`;
      await sql`INSERT INTO hub.invitation (tenant_id, email, expires_at) VALUES (${o!.id}, 'a4@test.local', ${future()})`;
      await sql`DELETE FROM hub.organization WHERE id = ${o!.id}`;
      expect(await sql`SELECT id FROM hub.invitation WHERE tenant_id = ${o!.id}`).toHaveLength(0);
    });
  });
});
