/**
 * Invitation + member-management repositories — real database (spec 0011, T-0701 task 3).
 * Runs only when DATABASE_URL is set; use a disposable database.
 */
import { randomUUID } from 'node:crypto';
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  InvitationDeniedError, InviteInputSchema, changeMember, createInvitation, listInvitations, revokeInvitation, withTenant,
} from '../index.js';

const DATABASE_URL = process.env['DATABASE_URL'];
const describeDb = DATABASE_URL ? describe : describe.skip;

describeDb('invitation repositories — real database', () => {
  let sql: ReturnType<typeof postgres>;
  let A: string;
  let B: string;
  const roles = { owner: '', admin: '', viewer: '', viewerB: '' };
  const users = { owner: '', admin: '', viewer: '', other: '' };
  const mem = { owner: '', admin: '', viewer: '', otherB: '' };
  const tag = randomUUID().slice(0, 8);
  const email = (n: string) => `${n}.${tag}@test.local`;
  const ownerActor = { userId: '', permissions: ['*'] as const };
  const adminActor = { userId: '', permissions: ['platform.*', 'crm.*'] as const };

  const invite = (n: string, roleId: string, actor: { userId: string | null; permissions: readonly string[] } = ownerActor, tenant = A, opts = {}) =>
    withTenant(tenant, (db) => createInvitation(db, tenant, actor, InviteInputSchema.parse({ email: email(n), roleId }), { maxPerMinute: 1000, ...opts }));
  const denied = async (p: Promise<unknown>) => {
    const e = await p.then(() => null, (x: unknown) => x);
    expect(e).toBeInstanceOf(InvitationDeniedError);
    return e as InvitationDeniedError;
  };
  const auditRows = (tenant: string, action: string) =>
    sql<{ entity_id: string; payload: Record<string, unknown> | null; actor_id: string | null }[]>`
      SELECT entity_id, payload, actor_id FROM hub.audit_log WHERE tenant_id = ${tenant} AND action = ${action} ORDER BY created_at`;

  beforeAll(async () => {
    sql = postgres(DATABASE_URL as string, { max: 6, prepare: false });
    const orgs = await sql<{ id: string }[]>`
      INSERT INTO hub.organization (name, slug, industry) VALUES ('rep A', ${`rep-a-${tag}`}, 'it'), ('rep B', ${`rep-b-${tag}`}, 'it') RETURNING id`;
    A = orgs[0]!.id; B = orgs[1]!.id;
    const mkRole = async (t: string, name: string, p: string[]) =>
      (await sql<{ id: string }[]>`INSERT INTO hub.role (tenant_id, name, permissions) VALUES (${t}, ${name}, ${p}) RETURNING id`)[0]!.id;
    roles.owner = await mkRole(A, 'Owner', ['*']);
    roles.admin = await mkRole(A, 'Admin', ['platform.*', 'crm.*']);
    roles.viewer = await mkRole(A, 'Viewer', ['crm.record.view']);
    roles.viewerB = await mkRole(B, 'Viewer', ['crm.record.view']);
    const mkUser = async (n: string) => (await sql<{ id: string }[]>`INSERT INTO hub."user" (email) VALUES (${email(n)}) RETURNING id`)[0]!.id;
    users.owner = await mkUser('owner'); users.admin = await mkUser('admin'); users.viewer = await mkUser('viewer'); users.other = await mkUser('otherb');
    const mkMem = async (t: string, u: string, r: string) =>
      (await sql<{ id: string }[]>`INSERT INTO hub.membership (tenant_id, user_id, role_id, status) VALUES (${t}, ${u}, ${r}, 'active') RETURNING id`)[0]!.id;
    mem.owner = await mkMem(A, users.owner, roles.owner);
    mem.admin = await mkMem(A, users.admin, roles.admin);
    mem.viewer = await mkMem(A, users.viewer, roles.viewer);
    mem.otherB = await mkMem(B, users.other, roles.viewerB);
    (ownerActor as { userId: string }).userId = users.owner;
    (adminActor as { userId: string }).userId = users.admin;
  });

  afterAll(async () => {
    await sql`DELETE FROM hub.organization WHERE id IN (${A}, ${B})`;
    await sql`DELETE FROM hub."user" WHERE email LIKE ${`%.${tag}@test.local`}`;
    await sql.end();
  });

  describe('createInvitation', () => {
    it('creates a pending invitation with a default expiry, invited_by, and an audit entry without the email', async () => {
      const before = Date.now();
      const inv = await invite('new1', roles.viewer);
      expect(inv).toMatchObject({ tenantId: A, email: email('new1'), status: 'pending', roleId: roles.viewer, invitedBy: users.owner });
      const days = (inv.expiresAt.getTime() - before) / 86_400_000;
      expect(days).toBeGreaterThan(13.9);
      expect(days).toBeLessThan(14.1);
      const [row] = await auditRows(A, 'iam.invitation.create').then((r) => r.filter((x) => x.entity_id === inv.id));
      expect(row).toBeDefined();
      expect(row!.actor_id).toBe(users.owner);
      expect(JSON.stringify(row!.payload)).not.toContain('test.local');
    });

    it('rejects a duplicate pending invitation and an existing active member (CONFLICT)', async () => {
      await invite('dup', roles.viewer);
      expect((await denied(invite('dup', roles.viewer))).reason).toBe('already_invited');
      const asMember = withTenant(A, (db) => createInvitation(db, A, ownerActor, InviteInputSchema.parse({ email: email('viewer'), roleId: roles.viewer })));
      expect((await denied(asMember)).reason).toBe('already_member');
    });

    it('a role from another tenant is NOT_FOUND; a missing permission or a role above the actor is FORBIDDEN', async () => {
      expect((await denied(invite('x1', roles.viewerB))).code).toBe('NOT_FOUND');
      expect((await denied(invite('x2', roles.viewer, { userId: users.viewer, permissions: ['crm.record.view'] }))).code).toBe('FORBIDDEN');
      expect((await denied(invite('x3', roles.owner, adminActor))).reason).toBe('role_exceeds_actor');
    });

    it('an expired pending invitation does not block a new one and is marked expired', async () => {
      const old = await invite('exp', roles.viewer);
      await sql`UPDATE hub.invitation SET expires_at = now() - interval '1 minute' WHERE id = ${old.id}`;
      const fresh = await invite('exp', roles.viewer);
      expect(fresh.id).not.toBe(old.id);
      const [o] = await sql<{ status: string }[]>`SELECT status FROM hub.invitation WHERE id = ${old.id}`;
      expect(o?.status).toBe('expired');
    });

    it('enforces the pending limit', async () => {
      const pending = await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM hub.invitation WHERE tenant_id = ${A} AND status = 'pending'`;
      const e = await denied(invite('lim', roles.viewer, ownerActor, A, { maxPending: pending[0]!.n }));
      expect(e.code).toBe('TOO_MANY_REQUESTS');
    });

    it('NFR-INV-02: rate limit per minute counts recent invitations of any status', async () => {
      const recent = await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM hub.invitation WHERE tenant_id = ${A} AND created_at > now() - interval '60 seconds'`;
      const e = await denied(invite('rate', roles.viewer, ownerActor, A, { maxPerMinute: recent[0]!.n }));
      expect(e).toMatchObject({ code: 'TOO_MANY_REQUESTS', reason: 'rate_limit' });
      expect((await invite('rate', roles.viewer, ownerActor, A, { maxPerMinute: recent[0]!.n + 1 })).status).toBe('pending');
    });

    it('works inside the other tenant independently (same email can be invited in B)', async () => {
      const inv = await invite('dup', roles.viewerB, { userId: null, permissions: ['*'] }, B);
      expect(inv.tenantId).toBe(B);
      expect(inv.invitedBy).toBeNull();
    });
  });

  describe('listInvitations', () => {
    it('lists only the tenant’s invitations, with role name and computed state', async () => {
      const inv = await invite('lst', roles.viewer);
      await sql`UPDATE hub.invitation SET expires_at = now() - interval '1 second' WHERE id = ${inv.id}`;
      const inA = await withTenant(A, (db) => listInvitations(db, A));
      const inB = await withTenant(B, (db) => listInvitations(db, B));
      const row = inA.find((r) => r.id === inv.id);
      expect(row).toMatchObject({ state: 'expired', roleName: 'Viewer' });
      expect(inB.find((r) => r.id === inv.id)).toBeUndefined();
      expect(inB.every((r) => r.tenantId === B)).toBe(true);
    });
  });

  describe('revokeInvitation', () => {
    it('revokes a pending invitation and audits it; a second revoke is CONFLICT', async () => {
      const inv = await invite('rev', roles.viewer);
      const done = await withTenant(A, (db) => revokeInvitation(db, A, ownerActor, inv.id));
      expect(done.status).toBe('revoked');
      expect((await auditRows(A, 'iam.invitation.revoke')).some((r) => r.entity_id === inv.id)).toBe(true);
      expect((await denied(withTenant(A, (db) => revokeInvitation(db, A, ownerActor, inv.id)))).code).toBe('CONFLICT');
    });

    it('an invitation of another tenant is NOT_FOUND and stays pending', async () => {
      const inv = await invite('rev2', roles.viewerB, ownerActor, B);
      expect((await denied(withTenant(A, (db) => revokeInvitation(db, A, ownerActor, inv.id)))).code).toBe('NOT_FOUND');
      const [row] = await sql<{ status: string }[]>`SELECT status FROM hub.invitation WHERE id = ${inv.id}`;
      expect(row?.status).toBe('pending');
    });

    it('an Admin cannot revoke an invitation for an Owner role', async () => {
      const inv = await invite('rev3', roles.owner);
      expect((await denied(withTenant(A, (db) => revokeInvitation(db, A, adminActor, inv.id)))).code).toBe('FORBIDDEN');
    });
  });

  describe('changeMember', () => {
    it('changes the role and audits the previous and new role ids', async () => {
      const updated = await withTenant(A, (db) => changeMember(db, A, ownerActor, mem.viewer, { type: 'set_role', roleId: roles.admin }));
      expect(updated).toMatchObject({ roleId: roles.admin, status: 'active' });
      const rows = await auditRows(A, 'iam.member.role_change');
      expect(rows.at(-1)!.payload).toMatchObject({ userId: users.viewer, fromRoleId: roles.viewer, toRoleId: roles.admin });
      await withTenant(A, (db) => changeMember(db, A, ownerActor, mem.viewer, { type: 'set_role', roleId: roles.viewer }));
    });

    it('suspends and reactivates; a suspended member loses access (no active membership)', async () => {
      await withTenant(A, (db) => changeMember(db, A, ownerActor, mem.viewer, { type: 'suspend' }));
      const [s] = await sql<{ status: string }[]>`SELECT status FROM hub.membership WHERE id = ${mem.viewer}`;
      expect(s?.status).toBe('suspended');
      expect((await denied(withTenant(A, (db) => changeMember(db, A, ownerActor, mem.viewer, { type: 'suspend' })))).reason).toBe('not_active');
      await withTenant(A, (db) => changeMember(db, A, ownerActor, mem.viewer, { type: 'reactivate' }));
      expect((await auditRows(A, 'iam.member.suspend')).length).toBeGreaterThan(0);
      expect((await auditRows(A, 'iam.member.reactivate')).length).toBeGreaterThan(0);
    });

    it('FR-INV-09: the last active Owner cannot be suspended or demoted', async () => {
      expect((await denied(withTenant(A, (db) => changeMember(db, A, ownerActor, mem.owner, { type: 'suspend' })))).reason).toBe('last_owner');
      expect((await denied(withTenant(A, (db) => changeMember(db, A, ownerActor, mem.owner, { type: 'set_role', roleId: roles.admin })))).reason).toBe('last_owner');
    });

    it('FR-INV-10: an Admin cannot touch an Owner or promote to Owner', async () => {
      expect((await denied(withTenant(A, (db) => changeMember(db, A, adminActor, mem.owner, { type: 'suspend' })))).reason).toBe('target_exceeds_actor');
      expect((await denied(withTenant(A, (db) => changeMember(db, A, adminActor, mem.viewer, { type: 'set_role', roleId: roles.owner })))).reason).toBe('role_exceeds_actor');
    });

    it('a membership or role of another tenant is NOT_FOUND', async () => {
      expect((await denied(withTenant(A, (db) => changeMember(db, A, ownerActor, mem.otherB, { type: 'suspend' })))).code).toBe('NOT_FOUND');
      expect((await denied(withTenant(A, (db) => changeMember(db, A, ownerActor, mem.viewer, { type: 'set_role', roleId: roles.viewerB })))).code).toBe('NOT_FOUND');
    });

    it('concurrency: two Owners demoting each other — the second waits for the first and is then denied (one Owner remains)', async () => {
      const [u2] = await sql<{ id: string }[]>`INSERT INTO hub."user" (email) VALUES (${email('owner2')}) RETURNING id`;
      const [m2] = await sql<{ id: string }[]>`INSERT INTO hub.membership (tenant_id, user_id, role_id, status) VALUES (${A}, ${u2!.id}, ${roles.owner}, 'active') RETURNING id`;
      const o2 = { userId: u2!.id, permissions: ['*'] as const };
      let release!: () => void;
      const gate = new Promise<void>((r) => { release = r; });
      let firstDone!: () => void;
      const firstApplied = new Promise<void>((r) => { firstDone = r; });
      // Transaction 1 demotes owner2 and stays open (uncommitted) until the gate opens.
      const first = withTenant(A, async (db) => {
        const r = await changeMember(db, A, ownerActor, m2!.id, { type: 'set_role', roleId: roles.admin });
        firstDone();
        await gate;
        return r;
      });
      await firstApplied;
      // Transaction 2 tries to demote the other Owner meanwhile. It must block on the Owner lock.
      const second = withTenant(A, (db) => changeMember(db, A, o2, mem.owner, { type: 'set_role', roleId: roles.admin })).then(
        () => 'applied' as const, (e: unknown) => (e instanceof InvitationDeniedError ? e.reason : 'error'));
      const early = await Promise.race([second, new Promise<'blocked'>((r) => setTimeout(() => r('blocked'), 400))]);
      expect(early).toBe('blocked');
      release();
      await first;
      expect(await second).toBe('last_owner');
      const owners = await sql`SELECT m.id FROM hub.membership m JOIN hub.role r ON r.id = m.role_id WHERE m.tenant_id = ${A} AND m.status = 'active' AND '*' = ANY(r.permissions)`;
      expect(owners).toHaveLength(1);
    });
  });
});
