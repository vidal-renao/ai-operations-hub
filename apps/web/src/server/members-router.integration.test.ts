/**
 * `members` router through the real stack (AUTH_MODE=entra): real session cookies, real createContext,
 * real permissionProcedure, real repositories (spec 0011, T-0701 task 5). Runs only when DATABASE_URL is set.
 */
import { randomUUID } from 'node:crypto';
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { TRPCError } from '@trpc/server';
import { hashSessionToken } from '../lib/auth-session-token.js';
import { createContext } from './context.js';
import { appRouter } from './routers/_app.js';

const DATABASE_URL = process.env['DATABASE_URL'];
const describeDb = DATABASE_URL ? describe : describe.skip;

describeDb('members router through the real tRPC stack (AUTH_MODE=entra)', () => {
  let sql: ReturnType<typeof postgres>;
  const tag = randomUUID().slice(0, 8);
  const slugA = `mr-a-${tag}`;
  const slugB = `mr-b-${tag}`;
  let A: string;
  const roles = { owner: '', admin: '', viewer: '', noTickets: '', ownerB: '' };
  const mem = { owner: '', viewer: '' };
  const cookie = { owner: `tok-${randomUUID()}`, admin: `tok-${randomUUID()}`, viewer: `tok-${randomUUID()}`, outsider: `tok-${randomUUID()}` };
  const previousMode = process.env['AUTH_MODE'];

  const api = (who: keyof typeof cookie | null) =>
    appRouter.createCaller(createContext(new Request('http://localhost/api/trpc/x', {
      headers: who ? { cookie: `authjs.session-token=${cookie[who]}` } : {},
    })));
  const fail = async (p: Promise<unknown>) => {
    const e = await p.then(() => null, (x: unknown) => x);
    expect(e).toBeInstanceOf(TRPCError);
    return e as TRPCError;
  };
  const tickets = (who: keyof typeof cookie) => api(who).itsm.listTickets({ tenantSlug: slugA });

  beforeAll(async () => {
    sql = postgres(DATABASE_URL as string, { max: 2, prepare: false });
    const orgs = await sql<{ id: string }[]>`INSERT INTO hub.organization (name, slug, industry) VALUES ('mr A', ${slugA}, 'it'), ('mr B', ${slugB}, 'it') RETURNING id`;
    A = orgs[0]!.id;
    const B = orgs[1]!.id;
    const mkRole = async (t: string, n: string, p: string[]) => (await sql<{ id: string }[]>`INSERT INTO hub.role (tenant_id, name, permissions) VALUES (${t}, ${n}, ${p}) RETURNING id`)[0]!.id;
    roles.owner = await mkRole(A, 'Owner', ['*']);
    roles.admin = await mkRole(A, 'Admin', ['platform.*', 'itsm.*']);
    roles.viewer = await mkRole(A, 'Viewer', ['itsm.ticket.view']);
    roles.noTickets = await mkRole(A, 'NoTickets', ['crm.record.view']);
    roles.ownerB = await mkRole(B, 'Owner', ['*']);
    const mk = async (n: string, t: string, r: string, c: string) => {
      const u = (await sql<{ id: string }[]>`INSERT INTO hub."user" (email) VALUES (${`${n}.${tag}@test.local`}) RETURNING id`)[0]!.id;
      const m = (await sql<{ id: string }[]>`INSERT INTO hub.membership (tenant_id, user_id, role_id, status) VALUES (${t}, ${u}, ${r}, 'active') RETURNING id`)[0]!.id;
      await sql`INSERT INTO hub.session (user_id, session_token, expires_at) VALUES (${u}, ${hashSessionToken(c)}, now() + interval '1 day')`;
      return m;
    };
    mem.owner = await mk('owner', A, roles.owner, cookie.owner);
    await mk('admin', A, roles.admin, cookie.admin);
    mem.viewer = await mk('viewer', A, roles.viewer, cookie.viewer);
    await mk('outsider', B, roles.ownerB, cookie.outsider);
    process.env['AUTH_MODE'] = 'entra';
  });

  afterAll(async () => {
    if (previousMode === undefined) delete process.env['AUTH_MODE']; else process.env['AUTH_MODE'] = previousMode;
    await sql`DELETE FROM hub.session WHERE user_id IN (SELECT id FROM hub."user" WHERE email LIKE ${`%.${tag}@test.local`})`;
    await sql`DELETE FROM hub.organization WHERE slug IN (${slugA}, ${slugB})`;
    await sql`DELETE FROM hub."user" WHERE email LIKE ${`%.${tag}@test.local`}`;
    await sql.end({ timeout: 5 });
  });

  it('an Owner invites, the invitation is listed as usable, and the audit entry exists', async () => {
    const inv = await api('owner').members.invite({ tenantSlug: slugA, email: ` New.${tag}@Test.Local `, roleId: roles.viewer });
    expect(inv).toMatchObject({ email: `new.${tag}@test.local`, status: 'pending' });
    const list = await api('owner').members.listInvitations({ tenantSlug: slugA });
    expect(list.find((i) => i.id === inv.id)).toMatchObject({ state: 'usable', roleName: 'Viewer' });
    const audit = await sql`SELECT 1 FROM hub.audit_log WHERE tenant_id = ${A} AND action = 'iam.invitation.create' AND entity_id = ${inv.id}`;
    expect(audit).toHaveLength(1);
  });

  it('FR-INV-10: an Admin can invite a Viewer but not an Owner (reason role_exceeds_actor)', async () => {
    await api('admin').members.invite({ tenantSlug: slugA, email: `adm1.${tag}@test.local`, roleId: roles.viewer });
    const e = await fail(api('admin').members.invite({ tenantSlug: slugA, email: `adm2.${tag}@test.local`, roleId: roles.owner }));
    expect(e).toMatchObject({ code: 'FORBIDDEN', message: 'role_exceeds_actor' });
  });

  it('FR-INV-11: a Viewer (no platform.users.manage) is FORBIDDEN on every procedure; no cookie is UNAUTHORIZED', async () => {
    expect((await fail(api('viewer').members.listInvitations({ tenantSlug: slugA }))).code).toBe('FORBIDDEN');
    expect((await fail(api('viewer').members.invite({ tenantSlug: slugA, email: `v.${tag}@test.local`, roleId: roles.viewer }))).code).toBe('FORBIDDEN');
    expect((await fail(api(null).members.listInvitations({ tenantSlug: slugA }))).code).toBe('UNAUTHORIZED');
  });

  it('cross-tenant: the Owner of tenant B cannot use tenant A, and cannot touch A’s ids through B', async () => {
    expect((await fail(api('outsider').members.listInvitations({ tenantSlug: slugA }))).code).toBe('FORBIDDEN');
    const [row] = await sql<{ id: string }[]>`SELECT id FROM hub.invitation WHERE tenant_id = ${A} LIMIT 1`;
    expect((await fail(api('outsider').members.revokeInvitation({ tenantSlug: slugB, invitationId: row!.id }))).code).toBe('NOT_FOUND');
    expect((await fail(api('outsider').members.suspendMember({ tenantSlug: slugB, membershipId: mem.viewer }))).code).toBe('NOT_FOUND');
    const [still] = await sql<{ status: string }[]>`SELECT status FROM hub.invitation WHERE id = ${row!.id}`;
    expect(still?.status).toBe('pending');
  });

  it('FR-INV-08: suspending cuts access on the next request (session still valid); reactivating restores it', async () => {
    expect(Array.isArray(await tickets('viewer'))).toBe(true);
    await api('owner').members.suspendMember({ tenantSlug: slugA, membershipId: mem.viewer });
    expect((await fail(tickets('viewer'))).code).toBe('FORBIDDEN');
    await api('owner').members.reactivateMember({ tenantSlug: slugA, membershipId: mem.viewer });
    expect(Array.isArray(await tickets('viewer'))).toBe(true);
  });

  it('FR-INV-07: a role change takes effect on the next request without a new session', async () => {
    await api('owner').members.changeRole({ tenantSlug: slugA, membershipId: mem.viewer, roleId: roles.noTickets });
    expect((await fail(tickets('viewer'))).code).toBe('FORBIDDEN');
    await api('owner').members.changeRole({ tenantSlug: slugA, membershipId: mem.viewer, roleId: roles.viewer });
    expect(Array.isArray(await tickets('viewer'))).toBe(true);
  });

  it('FR-INV-09: the only Owner cannot suspend themselves (PRECONDITION_FAILED last_owner)', async () => {
    const e = await fail(api('owner').members.suspendMember({ tenantSlug: slugA, membershipId: mem.owner }));
    expect(e).toMatchObject({ code: 'PRECONDITION_FAILED', message: 'last_owner' });
  });

  it('an Admin cannot suspend the Owner (target_exceeds_actor)', async () => {
    const e = await fail(api('admin').members.suspendMember({ tenantSlug: slugA, membershipId: mem.owner }));
    expect(e).toMatchObject({ code: 'FORBIDDEN', message: 'target_exceeds_actor' });
  });

  it('revoking closes the invitation; a second revoke is CONFLICT', async () => {
    const inv = await api('owner').members.invite({ tenantSlug: slugA, email: `rv.${tag}@test.local`, roleId: roles.viewer });
    expect((await api('owner').members.revokeInvitation({ tenantSlug: slugA, invitationId: inv.id })).status).toBe('revoked');
    expect((await fail(api('owner').members.revokeInvitation({ tenantSlug: slugA, invitationId: inv.id }))).code).toBe('CONFLICT');
  });
});
