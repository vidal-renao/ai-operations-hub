/**
 * Acceptance test of spec 0009 (closes the Fase A exposure, OQ-012): a user whose ONLY membership is
 * tenant A, calling any procedure with `tenantSlug: B`, must never reach tenant B's data — whatever the
 * headers say. Real DB session + membership, real createContext (AUTH_MODE=entra), real routers.
 * Runs only when DATABASE_URL is set (disposable database, BYPASSRLS app role).
 */
import { randomUUID } from 'node:crypto';
import postgres from 'postgres';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { TRPCError } from '@trpc/server';
import { hashSessionToken } from '../lib/auth-session-token.js';
import { createContext } from './context.js';
import { appRouter } from './routers/_app.js';

const DATABASE_URL = process.env['DATABASE_URL'];
const describeDb = DATABASE_URL ? describe : describe.skip;

describeDb('cross-tenant rejection through the real tRPC stack (AUTH_MODE=entra)', () => {
  let sql: ReturnType<typeof postgres>;
  const slugA = `xt-a-${randomUUID()}`;
  const slugB = `xt-b-${randomUUID()}`;
  let a: string;
  let b: string;
  let userId: string;
  const GOOD = `tok-${randomUUID()}`;
  const EXPIRED = `tok-${randomUUID()}`;
  const previousMode = process.env['AUTH_MODE'];

  const call = (slug: string, cookie?: string, headers: Record<string, string> = {}) => {
    const req = new Request('http://localhost/api/trpc/itsm.listTickets', {
      headers: { ...(cookie ? { cookie: `authjs.session-token=${cookie}` } : {}), ...headers },
    });
    return appRouter.createCaller(createContext(req)).itsm.listTickets({ tenantSlug: slug });
  };
  const codeOf = async (p: Promise<unknown>): Promise<string> => {
    const e = await p.then(() => null, (err: unknown) => err);
    return e instanceof TRPCError ? e.code : 'NO_ERROR';
  };

  beforeAll(async () => {
    sql = postgres(DATABASE_URL as string, { max: 2, prepare: false });
    const orgs = await sql<{ id: string }[]>`
      INSERT INTO hub.organization (name, slug, industry) VALUES ('xt A', ${slugA}, 'it'), ('xt B', ${slugB}, 'it') RETURNING id`;
    a = orgs[0]!.id;
    b = orgs[1]!.id;
    const [u] = await sql<{ id: string }[]>`INSERT INTO hub."user" (email) VALUES (${`xt-${randomUUID()}@test.local`}) RETURNING id`;
    userId = u!.id;
    const [role] = await sql<{ id: string }[]>`
      INSERT INTO hub.role (tenant_id, name, permissions) VALUES (${a}, 'Agent', ARRAY['itsm.ticket.view']) RETURNING id`;
    await sql`INSERT INTO hub.membership (tenant_id, user_id, role_id, status) VALUES (${a}, ${userId}, ${role!.id}, 'active')`;
    await sql`INSERT INTO hub.session (user_id, session_token, expires_at) VALUES
      (${userId}, ${hashSessionToken(GOOD)}, now() + interval '1 day'),
      (${userId}, ${hashSessionToken(EXPIRED)}, now() - interval '1 day')`;
    process.env['AUTH_MODE'] = 'entra';
  });

  afterEach(() => { process.env['AUTH_MODE'] = 'entra'; });

  afterAll(async () => {
    if (previousMode === undefined) delete process.env['AUTH_MODE']; else process.env['AUTH_MODE'] = previousMode;
    if (!sql) return;
    if (a && b) {
      await sql`DELETE FROM hub.session WHERE user_id = ${userId}`;
      await sql`DELETE FROM hub.membership WHERE tenant_id IN (${a}, ${b})`;
      await sql`DELETE FROM hub.role WHERE tenant_id IN (${a}, ${b})`;
      await sql`DELETE FROM hub."user" WHERE id = ${userId}`;
      await sql`DELETE FROM hub.organization WHERE id IN (${a}, ${b})`;
    }
    await sql.end({ timeout: 5 });
  });

  it('a member reads their own tenant', async () => {
    expect(Array.isArray(await call(slugA, GOOD))).toBe(true);
  });

  it('the same session asking for tenant B is FORBIDDEN', async () => {
    expect(await codeOf(call(slugB, GOOD))).toBe('FORBIDDEN');
  });

  it('a spoofed x-tenant-slug header does not help (header A, input B)', async () => {
    expect(await codeOf(call(slugB, GOOD, { 'x-tenant-slug': slugA }))).toBe('FORBIDDEN');
  });

  it('an unknown tenant slug is FORBIDDEN, not NOT_FOUND (no tenant enumeration)', async () => {
    expect(await codeOf(call(`nope-${randomUUID()}`, GOOD))).toBe('FORBIDDEN');
  });

  it('no cookie → UNAUTHORIZED', async () => {
    expect(await codeOf(call(slugA))).toBe('UNAUTHORIZED');
  });

  it('a forged cookie → UNAUTHORIZED', async () => {
    expect(await codeOf(call(slugA, 'forged-token'))).toBe('UNAUTHORIZED');
  });

  it('an expired session → UNAUTHORIZED (never falls back to the demo owner)', async () => {
    expect(await codeOf(call(slugA, EXPIRED))).toBe('UNAUTHORIZED');
  });

  it('the stored token is the hash: presenting the stored hash as the cookie does not log in', async () => {
    expect(await codeOf(call(slugA, hashSessionToken(GOOD)))).toBe('UNAUTHORIZED');
  });

  it('AUTH_MODE=demo keeps today\'s behaviour (demo owner, any tenant behind the gate)', async () => {
    process.env['AUTH_MODE'] = 'demo';
    expect(Array.isArray(await call(slugB))).toBe(true);
  });
});
