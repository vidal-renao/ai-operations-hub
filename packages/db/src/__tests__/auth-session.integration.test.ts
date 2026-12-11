/**
 * Session + membership lookups used by getSession() (T-1053 task 5/6, spec 0009).
 * Runs only when DATABASE_URL is set (disposable database, BYPASSRLS app role).
 */
import { randomUUID } from 'node:crypto';
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { findActiveMemberPermissions, findSessionByTokenHash } from '../index.js';

const DATABASE_URL = process.env['DATABASE_URL'];
const describeDb = DATABASE_URL ? describe : describe.skip;

describeDb('session and membership lookups — real database', () => {
  let sql: ReturnType<typeof postgres>;
  let a: string;
  let b: string;
  let userId: string;
  let strangerId: string;
  const hash = `h-${randomUUID()}`;
  const expires = new Date('2031-01-01T00:00:00Z');

  beforeAll(async () => {
    sql = postgres(DATABASE_URL as string, { max: 2, prepare: false });
    const orgs = await sql<{ id: string }[]>`
      INSERT INTO hub.organization (name, slug, industry)
      VALUES ('auth A', ${`auth-a-${randomUUID()}`}, 'it'), ('auth B', ${`auth-b-${randomUUID()}`}, 'it')
      RETURNING id`;
    a = orgs[0]!.id;
    b = orgs[1]!.id;
    const users = await sql<{ id: string }[]>`
      INSERT INTO hub."user" (email) VALUES (${`u-${randomUUID()}@test.local`}), (${`s-${randomUUID()}@test.local`})
      RETURNING id`;
    userId = users[0]!.id;
    strangerId = users[1]!.id;
    const [roleA] = await sql<{ id: string }[]>`
      INSERT INTO hub.role (tenant_id, name, permissions) VALUES (${a}, 'Agent', ARRAY['itsm.ticket.view','crm.record.view']) RETURNING id`;
    await sql`INSERT INTO hub.membership (tenant_id, user_id, role_id, status) VALUES (${a}, ${userId}, ${roleA!.id}, 'active')`;
    await sql`INSERT INTO hub.session (user_id, session_token, expires_at) VALUES (${userId}, ${hash}, ${expires})`;
  });

  afterAll(async () => {
    if (!sql) return;
    if (a && b) {
      await sql`DELETE FROM hub.session WHERE user_id IN (${userId}, ${strangerId})`;
      await sql`DELETE FROM hub.membership WHERE tenant_id IN (${a}, ${b})`;
      await sql`DELETE FROM hub.role WHERE tenant_id IN (${a}, ${b})`;
      await sql`DELETE FROM hub."user" WHERE id IN (${userId}, ${strangerId})`;
      await sql`DELETE FROM hub.organization WHERE id IN (${a}, ${b})`;
    }
    await sql.end({ timeout: 5 });
  });

  it('finds a session by its token hash and returns the user and expiry', async () => {
    const found = await findSessionByTokenHash(hash);
    expect(found?.userId).toBe(userId);
    expect(found?.expiresAt.getTime()).toBe(expires.getTime());
  });

  it('does not find a session by an unknown hash or by a plaintext-looking value', async () => {
    expect(await findSessionByTokenHash('nope')).toBeNull();
  });

  it('returns the role permissions for an active membership in that tenant', async () => {
    expect(await findActiveMemberPermissions(a, userId)).toEqual(['itsm.ticket.view', 'crm.record.view']);
  });

  it('CROSS-TENANT: a member of A has no membership in B (null, not empty)', async () => {
    expect(await findActiveMemberPermissions(b, userId)).toBeNull();
  });

  it('a user with no membership anywhere gets null', async () => {
    expect(await findActiveMemberPermissions(a, strangerId)).toBeNull();
  });

  it('a suspended membership is not a membership', async () => {
    await sql`UPDATE hub.membership SET status = 'suspended' WHERE tenant_id = ${a} AND user_id = ${userId}`;
    expect(await findActiveMemberPermissions(a, userId)).toBeNull();
    await sql`UPDATE hub.membership SET status = 'active' WHERE tenant_id = ${a} AND user_id = ${userId}`;
  });

  it('an active membership without a role yields [] (member, no permissions)', async () => {
    await sql`UPDATE hub.membership SET role_id = NULL WHERE tenant_id = ${a} AND user_id = ${userId}`;
    expect(await findActiveMemberPermissions(a, userId)).toEqual([]);
  });
});
