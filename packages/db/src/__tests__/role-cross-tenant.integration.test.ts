/**
 * hub.role — tenant isolation at the database (RLS) and at the repositories (spec 0012 NFR-ROL-01, T-0701b task 4).
 * Runs only when DATABASE_URL is set; use a disposable database.
 */
import { randomUUID } from 'node:crypto';
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  InvitationDeniedError, InviteInputSchema, RoleDeniedError, changeMember, createInvitation, createRole, deleteRole,
  listRolesWithUsage, updateRole, withTenant,
} from '../index.js';

const DATABASE_URL = process.env['DATABASE_URL'];
const describeDb = DATABASE_URL ? describe : describe.skip;
const CATALOG = ['crm.record.view', 'crm.record.manage'];

describeDb('hub.role — tenant isolation (real database)', () => {
  let sql: ReturnType<typeof postgres>;
  let A: string;
  let B: string;
  let roleA: string;
  let roleB: string;
  let memberA: string;
  const tag = randomUUID().slice(0, 8);
  const owner = { userId: null, permissions: ['*'] as readonly string[] };

  /** Runs fn as the `authenticated` role (RLS applies) with app.tenant_id set. Always rolled back. */
  async function asTenantRole<T>(tenantId: string | null, fn: (tx: postgres.TransactionSql) => Promise<T>): Promise<T> {
    let result!: T;
    await sql.begin(async (tx) => {
      await tx`SET LOCAL ROLE authenticated`;
      if (tenantId) await tx`SELECT set_config('app.tenant_id', ${tenantId}, true)`;
      result = await fn(tx);
      throw new Error('__rollback__');
    }).catch((e: unknown) => {
      if (!(e instanceof Error) || e.message !== '__rollback__') throw e;
    });
    return result;
  }
  const reasonOf = async (p: Promise<unknown>) => {
    const e = await p.then(() => null, (x: unknown) => x);
    expect(e instanceof RoleDeniedError || e instanceof InvitationDeniedError).toBe(true);
    return (e as RoleDeniedError | InvitationDeniedError).reason;
  };
  const roleRow = async (id: string) => (await sql<{ name: string; permissions: string[] }[]>`SELECT name, permissions FROM hub.role WHERE id = ${id}`)[0];

  beforeAll(async () => {
    sql = postgres(DATABASE_URL as string, { max: 3, prepare: false });
    const orgs = await sql<{ id: string }[]>`
      INSERT INTO hub.organization (name, slug, industry) VALUES ('rx A', ${`rx-a-${tag}`}, 'it'), ('rx B', ${`rx-b-${tag}`}, 'it') RETURNING id`;
    A = orgs[0]!.id; B = orgs[1]!.id;
    roleA = (await sql<{ id: string }[]>`INSERT INTO hub.role (tenant_id, name, permissions) VALUES (${A}, 'Viewer', ${['crm.record.view']}) RETURNING id`)[0]!.id;
    roleB = (await sql<{ id: string }[]>`INSERT INTO hub.role (tenant_id, name, permissions) VALUES (${B}, 'Viewer', ${['crm.record.view']}) RETURNING id`)[0]!.id;
    const u = (await sql<{ id: string }[]>`INSERT INTO hub."user" (email) VALUES (${`m.${tag}@test.local`}) RETURNING id`)[0]!.id;
    memberA = (await sql<{ id: string }[]>`INSERT INTO hub.membership (tenant_id, user_id, role_id, status) VALUES (${A}, ${u}, ${roleA}, 'active') RETURNING id`)[0]!.id;
  });

  afterAll(async () => {
    await sql`DELETE FROM hub.organization WHERE id IN (${A}, ${B})`;
    await sql`DELETE FROM hub."user" WHERE email LIKE ${`%.${tag}@test.local`}`;
    await sql.end();
  });

  describe('RLS (authenticated role, no BYPASSRLS)', () => {
    it('tenant A sees its role; tenant B and "no tenant" see nothing of it', async () => {
      expect(await asTenantRole(A, (tx) => tx`SELECT id FROM hub.role WHERE id = ${roleA}`)).toHaveLength(1);
      expect(await asTenantRole(B, (tx) => tx`SELECT id FROM hub.role WHERE id = ${roleA}`)).toHaveLength(0);
      // With no tenant set the policy must fail closed: zero rows, or an error (a pooled connection that
      // already used set_config returns '' and the uuid cast rejects it). Never any row.
      const none = await asTenantRole(null, (tx) => tx`SELECT id FROM hub.role`).then((rows) => rows.length, () => 'error');
      expect([0, 'error']).toContain(none);
    });
    it('tenant B cannot rename, empty or delete a role of tenant A', async () => {
      expect(await asTenantRole(B, (tx) => tx`UPDATE hub.role SET name = 'hacked', permissions = ${['*']} WHERE id = ${roleA} RETURNING id`)).toHaveLength(0);
      expect(await asTenantRole(B, (tx) => tx`DELETE FROM hub.role WHERE id = ${roleA} RETURNING id`)).toHaveLength(0);
      expect(await roleRow(roleA)).toEqual({ name: 'Viewer', permissions: ['crm.record.view'] });
    });
    it('tenant B cannot insert a role (e.g. one holding *) into tenant A (WITH CHECK)', async () => {
      await expect(asTenantRole(B, (tx) => tx`INSERT INTO hub.role (tenant_id, name, permissions) VALUES (${A}, 'Backdoor', ${['*']})`))
        .rejects.toThrow(/row-level security/);
    });
  });

  describe('repositories, called as tenant B / A with a foreign id that is known', () => {
    it('listRolesWithUsage never returns the other tenant\'s roles', async () => {
      const list = await withTenant(B, (db) => listRolesWithUsage(db, B));
      expect(list.map((r) => r.id)).toEqual([roleB]);
    });
    it('updateRole and deleteRole on a foreign role are role_not_found and change nothing', async () => {
      expect(await reasonOf(withTenant(B, (db) => updateRole(db, B, owner, roleA, { name: 'hacked', version: '' }, CATALOG)))).toBe('role_not_found');
      expect(await reasonOf(withTenant(B, (db) => deleteRole(db, B, owner, roleA)))).toBe('role_not_found');
      expect(await roleRow(roleA)).toEqual({ name: 'Viewer', permissions: ['crm.record.view'] });
    });
    it('a foreign role cannot be assigned: not by invitation, not to a member', async () => {
      const invite = withTenant(A, (db) => createInvitation(db, A, owner, InviteInputSchema.parse({ email: `i.${tag}@test.local`, roleId: roleB }), { maxPerMinute: 1000 }));
      expect(await reasonOf(invite)).toBe('role_not_found');
      expect(await reasonOf(withTenant(A, (db) => changeMember(db, A, owner, memberA, { type: 'set_role', roleId: roleB })))).toBe('role_not_found');
      expect((await sql`SELECT role_id FROM hub.membership WHERE id = ${memberA}`)[0]!['role_id']).toBe(roleA);
    });
    it('the same role name in two tenants is allowed and independent', async () => {
      const r = await withTenant(B, (db) => createRole(db, B, owner, { name: 'Shared', permissions: [] }, CATALOG));
      const r2 = await withTenant(A, (db) => createRole(db, A, owner, { name: 'Shared', permissions: [] }, CATALOG));
      expect(r.id).not.toBe(r2.id);
    });
  });
});
