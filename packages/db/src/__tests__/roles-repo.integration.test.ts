/**
 * Role repositories — real database (spec 0012, T-0701b task 2).
 * Runs only when DATABASE_URL is set; use a disposable database.
 */
import { randomUUID } from 'node:crypto';
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sql as dsql } from 'drizzle-orm';
import { CreateRoleInputSchema, RoleDeniedError, createRole, deleteRole, listRolesWithUsage, updateRole, withTenant } from '../index.js';

const DATABASE_URL = process.env['DATABASE_URL'];
const describeDb = DATABASE_URL ? describe : describe.skip;

const CATALOG = ['platform.dashboard.view', 'platform.users.manage', 'platform.billing.manage', 'crm.record.view', 'crm.record.manage', 'itsm.ticket.view'];

describeDb('role repositories — real database', () => {
  let sql: ReturnType<typeof postgres>;
  let A: string;
  let B: string;
  const roles = { owner: '', admin: '', viewer: '', other: '', bViewer: '' };
  const users = { owner: '', admin: '', viewer: '' };
  const tag = randomUUID().slice(0, 8);
  const ownerActor = { userId: '', permissions: ['*'] as readonly string[] };
  const adminActor = { userId: '', permissions: ['platform.*', 'crm.*'] as readonly string[] };

  const run = <T>(fn: (db: Parameters<Parameters<typeof withTenant>[1]>[0]) => Promise<T>, tenant = A) => withTenant(tenant, fn);
  const denied = async (p: Promise<unknown>) => {
    const e = await p.then(() => null, (x: unknown) => x);
    expect(e).toBeInstanceOf(RoleDeniedError);
    return e as RoleDeniedError;
  };
  const version = async (id: string) => (await sql<{ v: string }[]>`SELECT updated_at::text AS v FROM hub.role WHERE id = ${id}`)[0]!.v;
  const auditRows = (action: string) =>
    sql<{ entity_id: string; payload: Record<string, unknown> | null; actor_id: string | null }[]>`
      SELECT entity_id, payload, actor_id FROM hub.audit_log WHERE tenant_id = ${A} AND action = ${action} ORDER BY created_at`;

  beforeAll(async () => {
    sql = postgres(DATABASE_URL as string, { max: 6, prepare: false });
    const orgs = await sql<{ id: string }[]>`
      INSERT INTO hub.organization (name, slug, industry) VALUES ('role A', ${`role-a-${tag}`}, 'it'), ('role B', ${`role-b-${tag}`}, 'it') RETURNING id`;
    A = orgs[0]!.id; B = orgs[1]!.id;
    const mkRole = async (t: string, name: string, p: string[]) =>
      (await sql<{ id: string }[]>`INSERT INTO hub.role (tenant_id, name, permissions) VALUES (${t}, ${name}, ${p}) RETURNING id`)[0]!.id;
    roles.owner = await mkRole(A, 'Owner', ['*']);
    roles.admin = await mkRole(A, 'Admin', ['platform.*', 'crm.*']);
    roles.viewer = await mkRole(A, 'Viewer', ['crm.record.view']);
    roles.other = await mkRole(A, 'Other', ['crm.record.view']);
    roles.bViewer = await mkRole(B, 'Viewer', ['crm.record.view']);
    const mkUser = async (n: string) => (await sql<{ id: string }[]>`INSERT INTO hub."user" (email) VALUES (${`${n}.${tag}@test.local`}) RETURNING id`)[0]!.id;
    users.owner = await mkUser('owner'); users.admin = await mkUser('admin'); users.viewer = await mkUser('viewer');
    const mkMem = (u: string, r: string) =>
      sql`INSERT INTO hub.membership (tenant_id, user_id, role_id, status) VALUES (${A}, ${u}, ${r}, 'active')`;
    await mkMem(users.owner, roles.owner); await mkMem(users.admin, roles.admin); await mkMem(users.viewer, roles.viewer);
    ownerActor.userId = users.owner;
    adminActor.userId = users.admin;
  });

  afterAll(async () => {
    await sql`DELETE FROM hub.organization WHERE id IN (${A}, ${B})`;
    await sql`DELETE FROM hub."user" WHERE email LIKE ${`%.${tag}@test.local`}`;
    await sql.end();
  });

  describe('listRolesWithUsage', () => {
    it('lists only this tenant, with usage counts and a microsecond version', async () => {
      await sql`INSERT INTO hub.invitation (tenant_id, email, role_id, status, expires_at) VALUES
        (${A}, ${`pend.${tag}@test.local`}, ${roles.other}, 'pending', now() + interval '1 day'),
        (${A}, ${`old.${tag}@test.local`}, ${roles.other}, 'pending', now() - interval '1 day')`;
      const list = await run((db) => listRolesWithUsage(db, A));
      expect(list.map((r) => r.name).sort()).toEqual(['Admin', 'Other', 'Owner', 'Viewer']);
      const viewer = list.find((r) => r.id === roles.viewer)!;
      expect(viewer).toMatchObject({ members: 1, pendingInvitations: 0 });
      expect(list.find((r) => r.id === roles.other)).toMatchObject({ members: 0, pendingInvitations: 1 }); // the expired one does not count
      expect(viewer.version).toBe(await version(roles.viewer));
      expect(viewer.version).toMatch(/\.\d{1,6}/); // fractional seconds kept as text
      expect(list.some((r) => r.id === roles.bViewer)).toBe(false);
    });
  });

  describe('createRole', () => {
    it('creates, returns the role and audits without personal data', async () => {
      const r = await run((db) => createRole(db, A, adminActor, CreateRoleInputSchema.parse({ name: ' Helpdesk ', permissions: ['crm.record.view'] }), CATALOG));
      expect(r).toMatchObject({ name: 'Helpdesk', permissions: ['crm.record.view'] });
      const rows = await auditRows('iam.role.create');
      const row = rows.find((x) => x.entity_id === r.id)!;
      expect(row.actor_id).toBe(users.admin);
      expect(row.payload).toEqual({ name: 'Helpdesk', permissions: ['crm.record.view'] });
    });
    it('rejects a name already taken in any letter case, even concurrently', async () => {
      expect((await denied(run((db) => createRole(db, A, ownerActor, { name: 'VIEWER', permissions: [] }, CATALOG)))).reason).toBe('name_taken');
      // Deterministic race: the first transaction inserts "Race-x" and stays open; the second one, asking for
      // "RACE-x" (the unique index is case-sensitive), must wait for the advisory lock and then see the name.
      let release!: () => void;
      const gate = new Promise<void>((r) => { release = r; });
      let inserted!: () => void;
      const done = new Promise<void>((r) => { inserted = r; });
      const first = run(async (db) => {
        const r = await createRole(db, A, ownerActor, { name: `Race-${tag}`, permissions: [] }, CATALOG);
        inserted();
        await gate;
        return r;
      });
      await done;
      let secondFinished = false;
      const second = denied(run((db) => createRole(db, A, ownerActor, { name: `RACE-${tag}`, permissions: [] }, CATALOG)))
        .then((e) => { secondFinished = true; return e.reason; });
      await new Promise((r) => setTimeout(r, 300));
      expect(secondFinished).toBe(false); // blocked while the first transaction is open
      release();
      await first;
      expect(await second).toBe('name_taken');
      expect((await sql`SELECT 1 FROM hub.role WHERE tenant_id = ${A} AND lower(name) = ${`race-${tag}`}`).length).toBe(1);
    });
    it('FR-ROL-04/05: no escalation, no *, no unknown permission; nothing is written', async () => {
      const before = (await sql`SELECT 1 FROM hub.role WHERE tenant_id = ${A}`).length;
      expect((await denied(run((db) => createRole(db, A, adminActor, { name: 'Bill', permissions: ['itsm.ticket.view'] }, CATALOG)))).reason).toBe('permission_exceeds_actor');
      const star = await denied(run((db) => createRole(db, A, ownerActor, { name: 'Star', permissions: ['*'] }, CATALOG)));
      expect(star).toMatchObject({ code: 'BAD_REQUEST', reason: 'wildcard_not_allowed' });
      expect((await denied(run((db) => createRole(db, A, ownerActor, { name: 'Nope', permissions: ['x.y'] }, CATALOG)))).reason).toBe('unknown_permission');
      expect((await denied(run((db) => createRole(db, A, { userId: null, permissions: ['crm.record.view'] }, { name: 'NP', permissions: [] }, CATALOG)))).reason).toBe('missing_permission');
      expect((await sql`SELECT 1 FROM hub.role WHERE tenant_id = ${A}`).length).toBe(before);
    });
  });

  describe('updateRole', () => {
    it('updates name and permissions, bumps the version and audits the diff', async () => {
      const id = (await run((db) => createRole(db, A, ownerActor, { name: `Upd-${tag}`, permissions: ['crm.record.view'] }, CATALOG))).id;
      const v1 = await version(id);
      const r = await run((db) => updateRole(db, A, adminActor, id, { name: `Upd2-${tag}`, permissions: ['crm.record.manage'], version: v1 }, CATALOG));
      expect(r).toMatchObject({ name: `Upd2-${tag}`, permissions: ['crm.record.manage'] });
      expect(r.version).not.toBe(v1);
      expect(r.version).toBe(await version(id));
      const row = (await auditRows('iam.role.update')).find((x) => x.entity_id === id)!;
      expect(row.payload).toEqual({ fromName: `Upd-${tag}`, toName: `Upd2-${tag}`, added: ['crm.record.manage'], removed: ['crm.record.view'] });
    });
    it('FR-ROL-10: a stale version is rejected and nothing is written', async () => {
      const id = (await run((db) => createRole(db, A, ownerActor, { name: `Stale-${tag}`, permissions: [] }, CATALOG))).id;
      const v1 = await version(id);
      await run((db) => updateRole(db, A, ownerActor, id, { name: `Stale2-${tag}`, version: v1 }, CATALOG));
      const e = await denied(run((db) => updateRole(db, A, ownerActor, id, { name: `Stale3-${tag}`, version: v1 }, CATALOG)));
      expect(e).toMatchObject({ code: 'CONFLICT', reason: 'stale_role' });
      expect((await sql`SELECT name FROM hub.role WHERE id = ${id}`)[0]!['name']).toBe(`Stale2-${tag}`);
    });
    it('two concurrent edits with the same version: the second waits for the lock and gets stale_role', async () => {
      const id = (await run((db) => createRole(db, A, ownerActor, { name: `Conc-${tag}`, permissions: [] }, CATALOG))).id;
      const v1 = await version(id);
      let release!: () => void;
      const gate = new Promise<void>((r) => { release = r; });
      let firstStarted!: () => void;
      const started = new Promise<void>((r) => { firstStarted = r; });
      const first = run(async (db) => {
        const r = await updateRole(db, A, ownerActor, id, { name: `ConcA-${tag}`, version: v1 }, CATALOG);
        firstStarted();
        await gate; // keep the transaction (and the row lock) open
        return r;
      });
      await started;
      const second = denied(run((db) => updateRole(db, A, ownerActor, id, { name: `ConcB-${tag}`, version: v1 }, CATALOG))).then((e) => e.reason);
      await new Promise((r) => setTimeout(r, 300)); // the second is blocked on the row lock, not finished
      release();
      await first;
      expect(await second).toBe('stale_role');
      expect((await sql`SELECT name FROM hub.role WHERE id = ${id}`)[0]!['name']).toBe(`ConcA-${tag}`);
    });
    it('FR-ROL-03/04: Owner is protected; a stronger role cannot be edited; another tenant is not found', async () => {
      expect((await denied(run((db) => updateRole(db, A, ownerActor, roles.owner, { name: 'Boss', version: '' }, CATALOG)))).reason).toBe('owner_role_protected');
      const strong = (await run((db) => createRole(db, A, ownerActor, { name: `Strong-${tag}`, permissions: ['itsm.ticket.view'] }, CATALOG))).id;
      expect((await denied(run((db) => updateRole(db, A, adminActor, strong, { name: 'x', version: '' }, CATALOG)))).reason).toBe('role_exceeds_actor');
      expect((await denied(run((db) => updateRole(db, A, ownerActor, roles.bViewer, { name: 'hack', version: '' }, CATALOG)))).reason).toBe('role_not_found');
      expect((await sql`SELECT name FROM hub.role WHERE id = ${roles.bViewer}`)[0]!['name']).toBe('Viewer');
    });
    it('FR-ROL-07: the actor cannot drop platform.users.manage from a role they hold', async () => {
      const e = await denied(run((db) => updateRole(db, A, adminActor, roles.admin, { permissions: ['crm.*'], version: '' }, CATALOG)));
      // version '' is stale; read the real one to reach the self-lockout rule
      expect(e.reason).toBe('stale_role');
      const v = await version(roles.admin);
      const e2 = await denied(run((db) => updateRole(db, A, adminActor, roles.admin, { permissions: ['crm.*'], version: v }, CATALOG)));
      expect(e2).toMatchObject({ code: 'PRECONDITION_FAILED', reason: 'self_lockout' });
      // an actor who does not hold that role is not blocked by this rule (owner edits Admin)
      const ok = await run((db) => updateRole(db, A, ownerActor, roles.admin, { permissions: ['crm.*', 'platform.users.manage'], version: v }, CATALOG));
      expect(ok.permissions).toEqual(['crm.*', 'platform.users.manage']);
    });
    it('versions differ between two updates made in quick succession (microsecond precision)', async () => {
      const id = (await run((db) => createRole(db, A, ownerActor, { name: `Fast-${tag}`, permissions: [] }, CATALOG))).id;
      let v = await version(id);
      const seen = new Set([v]);
      for (let i = 0; i < 5; i++) {
        const r = await run((db) => updateRole(db, A, ownerActor, id, { name: `Fast${i}-${tag}`, version: v }, CATALOG));
        seen.add(r.version); v = r.version;
      }
      expect(seen.size).toBe(6);
    });
  });

  describe('deleteRole', () => {
    it('FR-ROL-06: blocked while a member or a usable invitation uses the role', async () => {
      expect((await denied(run((db) => deleteRole(db, A, ownerActor, roles.viewer)))).reason).toBe('role_in_use');
      expect((await denied(run((db) => deleteRole(db, A, ownerActor, roles.other)))).reason).toBe('role_in_use'); // usable invitation
      expect((await sql`SELECT 1 FROM hub.role WHERE id IN (${roles.viewer}, ${roles.other})`).length).toBe(2);
    });
    it('deletes an unused role (an expired pending invitation does not block) and audits', async () => {
      const r = await run((db) => createRole(db, A, ownerActor, { name: `Del-${tag}`, permissions: ['crm.record.view'] }, CATALOG));
      await sql`INSERT INTO hub.invitation (tenant_id, email, role_id, status, expires_at) VALUES (${A}, ${`del.${tag}@test.local`}, ${r.id}, 'pending', now() - interval '1 day')`;
      await run((db) => deleteRole(db, A, adminActor, r.id));
      expect((await sql`SELECT 1 FROM hub.role WHERE id = ${r.id}`).length).toBe(0);
      const row = (await auditRows('iam.role.delete')).find((x) => x.entity_id === r.id)!;
      expect(row.payload).toEqual({ name: `Del-${tag}`, permissions: ['crm.record.view'] });
    });
    it('delete vs a concurrent assignment: the usage is counted only after the assigner finishes, so the role is never deleted under a new member', async () => {
      const id = (await run((db) => createRole(db, A, ownerActor, { name: `Assign-${tag}`, permissions: [] }, CATALOG))).id;
      const extra = (await sql<{ id: string }[]>`INSERT INTO hub."user" (email) VALUES (${`assign.${tag}@test.local`}) RETURNING id`)[0]!.id;
      let release!: () => void;
      const gate = new Promise<void>((r) => { release = r; });
      let assigned!: () => void;
      const started = new Promise<void>((r) => { assigned = r; });
      // What task 3 makes every assigner do: share-lock the role, then point a membership at it.
      const assigner = run(async (db) => {
        await db.execute(dsql`SELECT id FROM hub.role WHERE id = ${id} FOR SHARE`);
        await db.execute(dsql`INSERT INTO hub.membership (tenant_id, user_id, role_id, status) VALUES (${A}, ${extra}, ${id}, 'active')`);
        assigned();
        await gate;
      });
      await started;
      const del = denied(run((db) => deleteRole(db, A, ownerActor, id))).then((e) => e.reason);
      await new Promise((r) => setTimeout(r, 300));
      release();
      await assigner;
      expect(await del).toBe('role_in_use');
      expect((await sql`SELECT role_id FROM hub.membership WHERE user_id = ${extra}`)[0]!['role_id']).toBe(id);
    });
    it('delete waits for an in-flight edit of the same role (row lock), then proceeds', async () => {
      const id = (await run((db) => createRole(db, A, ownerActor, { name: `DelRace-${tag}`, permissions: [] }, CATALOG))).id;
      const v1 = await version(id);
      let release!: () => void;
      const gate = new Promise<void>((r) => { release = r; });
      let edited!: () => void;
      const started = new Promise<void>((r) => { edited = r; });
      const edit = run(async (db) => {
        await updateRole(db, A, ownerActor, id, { name: `DelRace2-${tag}`, version: v1 }, CATALOG);
        edited();
        await gate;
      });
      await started;
      let deleted = false;
      const del = run((db) => deleteRole(db, A, ownerActor, id)).then(() => { deleted = true; });
      await new Promise((r) => setTimeout(r, 300));
      expect(deleted).toBe(false);
      release();
      await edit; await del;
      expect((await sql`SELECT 1 FROM hub.role WHERE id = ${id}`).length).toBe(0);
    });
    it('Owner protected, stronger role refused, another tenant not found', async () => {
      expect((await denied(run((db) => deleteRole(db, A, ownerActor, roles.owner)))).reason).toBe('owner_role_protected');
      expect((await denied(run((db) => deleteRole(db, A, ownerActor, roles.bViewer)))).reason).toBe('role_not_found');
      expect((await sql`SELECT 1 FROM hub.role WHERE id = ${roles.bViewer}`).length).toBe(1);
    });
  });
});
