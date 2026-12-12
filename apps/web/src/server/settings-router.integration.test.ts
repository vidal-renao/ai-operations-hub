/**
 * `settings` router through the real stack (AUTH_MODE=entra): real session cookies, real createContext,
 * real permissionProcedure, real repositories (spec 0015, T-0702a task 5). Runs only when DATABASE_URL is set.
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

describeDb('settings router through the real tRPC stack (AUTH_MODE=entra)', () => {
  let sql: ReturnType<typeof postgres>;
  const tag = randomUUID().slice(0, 8);
  const slugA = `sr-a-${tag}`;
  const slugB = `sr-b-${tag}`;
  let A: string;
  let B: string;
  const cookie = { owner: `tok-${randomUUID()}`, admin: `tok-${randomUUID()}`, usersOnly: `tok-${randomUUID()}`, viewer: `tok-${randomUUID()}`, outsider: `tok-${randomUUID()}` };
  type Who = keyof typeof cookie;
  const previousMode = process.env['AUTH_MODE'];

  const api = (who: Who | null) =>
    appRouter.createCaller(createContext(new Request('http://localhost/api/trpc/x', {
      headers: who ? { cookie: `authjs.session-token=${cookie[who]}` } : {},
    })));
  const fail = async (p: Promise<unknown>) => {
    const e = await p.then(() => null, (x: unknown) => x);
    expect(e).toBeInstanceOf(TRPCError);
    return e as TRPCError;
  };
  const get = (who: Who, slug = slugA) => api(who).settings.get({ tenantSlug: slug });

  beforeAll(async () => {
    sql = postgres(DATABASE_URL as string, { max: 2, prepare: false });
    const orgs = await sql<{ id: string }[]>`INSERT INTO hub.organization (name, slug, industry) VALUES ('sr A', ${slugA}, 'it'), ('sr B', ${slugB}, 'it') RETURNING id`;
    A = orgs[0]!.id; B = orgs[1]!.id;
    const mkRole = async (t: string, n: string, p: string[]) => (await sql<{ id: string }[]>`INSERT INTO hub.role (tenant_id, name, permissions) VALUES (${t}, ${n}, ${p}) RETURNING id`)[0]!.id;
    const owner = await mkRole(A, 'Owner', ['*']);
    const admin = await mkRole(A, 'Admin', ['platform.admin']);
    const usersOnly = await mkRole(A, 'Users', ['platform.users.manage']);
    const viewer = await mkRole(A, 'Viewer', ['itsm.ticket.view']);
    const ownerB = await mkRole(B, 'Owner', ['*']);
    const mk = async (n: string, t: string, r: string, c: string) => {
      const u = (await sql<{ id: string }[]>`INSERT INTO hub."user" (email) VALUES (${`${n}.${tag}@test.local`}) RETURNING id`)[0]!.id;
      await sql`INSERT INTO hub.membership (tenant_id, user_id, role_id, status) VALUES (${t}, ${u}, ${r}, 'active')`;
      await sql`INSERT INTO hub.session (user_id, session_token, expires_at) VALUES (${u}, ${hashSessionToken(c)}, now() + interval '1 day')`;
    };
    await mk('owner', A, owner, cookie.owner);
    await mk('admin', A, admin, cookie.admin);
    await mk('usersonly', A, usersOnly, cookie.usersOnly);
    await mk('viewer', A, viewer, cookie.viewer);
    await mk('outsider', B, ownerB, cookie.outsider);
    process.env['AUTH_MODE'] = 'entra';
  });

  afterAll(async () => {
    if (previousMode === undefined) delete process.env['AUTH_MODE']; else process.env['AUTH_MODE'] = previousMode;
    await sql`DELETE FROM hub.session WHERE user_id IN (SELECT id FROM hub."user" WHERE email LIKE ${`%.${tag}@test.local`})`;
    await sql`DELETE FROM hub.organization WHERE slug IN (${slugA}, ${slugB})`;
    await sql`DELETE FROM hub."user" WHERE email LIKE ${`%.${tag}@test.local`}`;
    await sql.end({ timeout: 5 });
  });

  it('FR-ORG-05: without platform.admin every procedure is FORBIDDEN; no cookie UNAUTHORIZED; another tenant owner FORBIDDEN', async () => {
    for (const who of ['viewer', 'usersOnly'] as const) {
      expect((await fail(get(who))).code).toBe('FORBIDDEN');
      expect((await fail(api(who).settings.updateName({ tenantSlug: slugA, name: 'x', expectedName: 'sr A' }))).code).toBe('FORBIDDEN');
      expect((await fail(api(who).settings.updateInvitationPolicy({ tenantSlug: slugA, ttlDays: 5, maxPending: 5, version: 'none' }))).code).toBe('FORBIDDEN');
    }
    expect((await fail(api(null).settings.get({ tenantSlug: slugA }))).code).toBe('UNAUTHORIZED');
    expect((await fail(get('outsider'))).code).toBe('FORBIDDEN');
  });

  it('an Admin reads defaults and renames; the new name is stored and audited (no personal data)', async () => {
    expect(await get('admin')).toMatchObject({ name: 'sr A', invitationTtlDays: 14, invitationMaxPending: 100, version: 'none' });
    const r = await api('admin').settings.updateName({ tenantSlug: slugA, name: '  sr A AG ', expectedName: 'sr A' });
    expect(r.name).toBe('sr A AG');
    const audits = await sql<{ actor_id: string | null; payload: unknown }[]>`SELECT actor_id, payload FROM hub.audit_log WHERE tenant_id = ${A} AND action = 'iam.org.update'`;
    expect(audits).toHaveLength(1);
    expect(audits[0]!.actor_id).not.toBeNull();
    expect(audits[0]!.payload).toEqual({ fromName: 'sr A', toName: 'sr A AG' });
  });

  it('an Admin WITHOUT platform.users.manage cannot change the invitation policy (OQ-037 A) and nothing is written', async () => {
    const e = await fail(api('admin').settings.updateInvitationPolicy({ tenantSlug: slugA, ttlDays: 5, maxPending: 5, version: 'none' }));
    expect(e.code).toBe('FORBIDDEN');
    expect(e.message).toBe('missing_permission');
    expect(await sql`SELECT 1 FROM hub.org_setting WHERE tenant_id = ${A}`).toHaveLength(0);
  });

  it('an Owner changes the policy; stale and out-of-range inputs are rejected', async () => {
    const r = await api('owner').settings.updateInvitationPolicy({ tenantSlug: slugA, ttlDays: 7, maxPending: 40, version: 'none' });
    expect(r).toMatchObject({ invitationTtlDays: 7, invitationMaxPending: 40 });
    expect(r.version).not.toBe('none');
    const stale = await fail(api('owner').settings.updateInvitationPolicy({ tenantSlug: slugA, ttlDays: 9, maxPending: 40, version: 'none' }));
    expect(stale).toMatchObject({ code: 'CONFLICT', message: 'stale_settings' });
    expect((await fail(api('owner').settings.updateInvitationPolicy({ tenantSlug: slugA, ttlDays: 31, maxPending: 40, version: r.version }))).code).toBe('BAD_REQUEST');
    expect((await fail(api('owner').settings.updateInvitationPolicy({ tenantSlug: slugA, ttlDays: 7, maxPending: 501, version: r.version }))).code).toBe('BAD_REQUEST');
  });

  it('FR-ORG-02: slug, region, plan, status, industry and modules cannot be sent (strict input)', async () => {
    for (const extra of ['slug', 'region', 'plan', 'status', 'industry', 'activeModules']) {
      const input = { tenantSlug: slugA, name: 'zzz', expectedName: 'sr A AG', [extra]: 'x' };
      expect((await fail(api('owner').settings.updateName(input as never))).code, extra).toBe('BAD_REQUEST');
    }
    const row = (await sql<{ slug: string; region: string; plan: string }[]>`SELECT slug, region, plan FROM hub.organization WHERE id = ${A}`)[0];
    expect(row).toEqual({ slug: slugA, region: 'eu-central-1', plan: 'starter' });
  });

  it('cross-tenant: the other tenant owner can edit only their own settings, and A is unchanged', async () => {
    await api('outsider').settings.updateName({ tenantSlug: slugB, name: 'sr B 2', expectedName: 'sr B' });
    expect((await get('owner')).name).toBe('sr A AG');
    expect((await fail(api('outsider').settings.updateName({ tenantSlug: slugA, name: 'pwned', expectedName: 'sr A AG' }))).code).toBe('FORBIDDEN');
    expect((await get('outsider', slugB)).name).toBe('sr B 2');
  });
});
