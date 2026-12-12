/**
 * `roles` router through the real stack (AUTH_MODE=entra): real session cookies, real createContext,
 * real permissionProcedure, real repositories (spec 0012, T-0701b task 5). Runs only when DATABASE_URL is set.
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

describeDb('roles router through the real tRPC stack (AUTH_MODE=entra)', () => {
  let sql: ReturnType<typeof postgres>;
  const tag = randomUUID().slice(0, 8);
  const slugA = `rr-a-${tag}`;
  const slugB = `rr-b-${tag}`;
  let A: string;
  const roles = { owner: '', admin: '', viewer: '', ownerB: '' };
  const mem = { viewer: '' };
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
  const find = async (who: keyof typeof cookie, id: string) => (await api(who).roles.list({ tenantSlug: slugA })).find((r) => r.id === id);

  beforeAll(async () => {
    sql = postgres(DATABASE_URL as string, { max: 2, prepare: false });
    const orgs = await sql<{ id: string }[]>`INSERT INTO hub.organization (name, slug, industry) VALUES ('rr A', ${slugA}, 'it'), ('rr B', ${slugB}, 'it') RETURNING id`;
    A = orgs[0]!.id;
    const B = orgs[1]!.id;
    const mkRole = async (t: string, n: string, p: string[]) => (await sql<{ id: string }[]>`INSERT INTO hub.role (tenant_id, name, permissions) VALUES (${t}, ${n}, ${p}) RETURNING id`)[0]!.id;
    roles.owner = await mkRole(A, 'Owner', ['*']);
    roles.admin = await mkRole(A, 'Admin', ['platform.users.manage', 'itsm.*']); // cannot grant crm or billing
    roles.viewer = await mkRole(A, 'Viewer', ['itsm.ticket.view']);
    roles.ownerB = await mkRole(B, 'Owner', ['*']);
    const mk = async (n: string, t: string, r: string, c: string) => {
      const u = (await sql<{ id: string }[]>`INSERT INTO hub."user" (email) VALUES (${`${n}.${tag}@test.local`}) RETURNING id`)[0]!.id;
      const m = (await sql<{ id: string }[]>`INSERT INTO hub.membership (tenant_id, user_id, role_id, status) VALUES (${t}, ${u}, ${r}, 'active') RETURNING id`)[0]!.id;
      await sql`INSERT INTO hub.session (user_id, session_token, expires_at) VALUES (${u}, ${hashSessionToken(c)}, now() + interval '1 day')`;
      return m;
    };
    await mk('owner', A, roles.owner, cookie.owner);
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

  it('FR-ROL-08: a Viewer is FORBIDDEN on every procedure; no cookie is UNAUTHORIZED; another tenant owner is FORBIDDEN', async () => {
    expect((await fail(api('viewer').roles.list({ tenantSlug: slugA }))).code).toBe('FORBIDDEN');
    expect((await fail(api('viewer').roles.create({ tenantSlug: slugA, name: 'x', permissions: [] }))).code).toBe('FORBIDDEN');
    expect((await fail(api('viewer').roles.update({ tenantSlug: slugA, roleId: roles.viewer, name: 'x', version: 'v' }))).code).toBe('FORBIDDEN');
    expect((await fail(api('viewer').roles.delete({ tenantSlug: slugA, roleId: roles.viewer }))).code).toBe('FORBIDDEN');
    expect((await fail(api(null).roles.list({ tenantSlug: slugA }))).code).toBe('UNAUTHORIZED');
    expect((await fail(api('outsider').roles.list({ tenantSlug: slugA }))).code).toBe('FORBIDDEN');
  });

  it('an Owner creates a role; it is listed with usage and a version, and the audit entry exists', async () => {
    const r = await api('owner').roles.create({ tenantSlug: slugA, name: `  Helpdesk-${tag} `, permissions: ['itsm.ticket.view'] });
    expect(r).toMatchObject({ name: `Helpdesk-${tag}`, permissions: ['itsm.ticket.view'] });
    expect(await find('owner', r.id)).toMatchObject({ members: 0, pendingInvitations: 0, version: r.version });
    const audit = await sql`SELECT 1 FROM hub.audit_log WHERE tenant_id = ${A} AND action = 'iam.role.create' AND entity_id = ${r.id}`;
    expect(audit).toHaveLength(1);
  });

  it('FR-ROL-04/05: an Admin cannot grant what they lack; * and unknown keys are BAD_REQUEST', async () => {
    const e = await fail(api('admin').roles.create({ tenantSlug: slugA, name: `Crm-${tag}`, permissions: ['crm.record.view'] }));
    expect(e).toMatchObject({ code: 'FORBIDDEN', message: 'permission_exceeds_actor' });
    expect(await fail(api('owner').roles.create({ tenantSlug: slugA, name: `Star-${tag}`, permissions: ['*'] }))).toMatchObject({ code: 'BAD_REQUEST', message: 'wildcard_not_allowed' });
    expect(await fail(api('owner').roles.create({ tenantSlug: slugA, name: `Unk-${tag}`, permissions: ['crm.record.nuke'] }))).toMatchObject({ code: 'BAD_REQUEST', message: 'unknown_permission' });
  });

  it('FR-ROL-03: the Owner role cannot be edited or deleted, by anyone', async () => {
    expect(await fail(api('owner').roles.update({ tenantSlug: slugA, roleId: roles.owner, name: 'Boss', version: 'v' }))).toMatchObject({ code: 'FORBIDDEN', message: 'owner_role_protected' });
    expect(await fail(api('owner').roles.delete({ tenantSlug: slugA, roleId: roles.owner }))).toMatchObject({ code: 'FORBIDDEN', message: 'owner_role_protected' });
  });

  it('FR-ROL-02: editing a role changes its members\' access on the very next request (no new session)', async () => {
    expect(Array.isArray(await tickets('viewer'))).toBe(true);
    const v = (await find('owner', roles.viewer))!.version;
    const out = await api('owner').roles.update({ tenantSlug: slugA, roleId: roles.viewer, permissions: [], version: v });
    expect(out.permissions).toEqual([]);
    expect((await fail(tickets('viewer'))).code).toBe('FORBIDDEN');
    await api('owner').roles.update({ tenantSlug: slugA, roleId: roles.viewer, permissions: ['itsm.ticket.view'], version: out.version });
    expect(Array.isArray(await tickets('viewer'))).toBe(true);
  });

  it('FR-ROL-10: a stale version is CONFLICT stale_role', async () => {
    const r = await api('owner').roles.create({ tenantSlug: slugA, name: `Stale-${tag}`, permissions: [] });
    await api('owner').roles.update({ tenantSlug: slugA, roleId: r.id, name: `Stale2-${tag}`, version: r.version });
    expect(await fail(api('owner').roles.update({ tenantSlug: slugA, roleId: r.id, name: `Stale3-${tag}`, version: r.version }))).toMatchObject({ code: 'CONFLICT', message: 'stale_role' });
  });

  it('FR-ROL-06: a role in use cannot be deleted; an unused one can', async () => {
    expect(await fail(api('owner').roles.delete({ tenantSlug: slugA, roleId: roles.viewer }))).toMatchObject({ code: 'CONFLICT', message: 'role_in_use' });
    const r = await api('owner').roles.create({ tenantSlug: slugA, name: `Del-${tag}`, permissions: [] });
    expect(await api('owner').roles.delete({ tenantSlug: slugA, roleId: r.id })).toEqual({ id: r.id });
    expect(await find('owner', r.id)).toBeUndefined();
    expect(await fail(api('owner').roles.delete({ tenantSlug: slugA, roleId: r.id }))).toMatchObject({ code: 'NOT_FOUND', message: 'role_not_found' });
  });

  it('FR-ROL-07: an Admin cannot remove platform.users.manage from the role they hold', async () => {
    const v = (await find('admin', roles.admin))!.version;
    expect(await fail(api('admin').roles.update({ tenantSlug: slugA, roleId: roles.admin, permissions: ['itsm.*'], version: v }))).toMatchObject({ code: 'PRECONDITION_FAILED', message: 'self_lockout' });
  });

  it('cross-tenant: the Owner of B cannot touch A through B, and A\'s role ids are not found in B', async () => {
    expect(await fail(api('outsider').roles.update({ tenantSlug: slugB, roleId: roles.viewer, name: 'hack', version: 'v' }))).toMatchObject({ code: 'NOT_FOUND', message: 'role_not_found' });
    expect(await fail(api('outsider').roles.delete({ tenantSlug: slugB, roleId: roles.viewer }))).toMatchObject({ code: 'NOT_FOUND', message: 'role_not_found' });
    expect((await sql`SELECT name FROM hub.role WHERE id = ${roles.viewer}`)[0]!['name']).toBe('Viewer');
    expect(mem.viewer).not.toBe('');
  });
});
