/**
 * Identity, linking and session-row queries behind the Auth.js adapter (T-1053 task 4, OQ-018 A).
 * Runs only when DATABASE_URL is set (disposable database, BYPASSRLS app role).
 */
import { randomUUID } from 'node:crypto';
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  createSessionRow, deleteSessionByTokenHash, findSessionByTokenHash, findUserByEmail, findUserById,
  findUserIdByAccount, getSessionAndUserByTokenHash, hasAnyActiveMembership, hasLinkedIdentity,
  linkIdentity, listUserTenants, updateSessionExpiry,
} from '../index.js';

const DATABASE_URL = process.env['DATABASE_URL'];
const describeDb = DATABASE_URL ? describe : describe.skip;

describeDb('identity linking and session rows — real database', () => {
  let sql: ReturnType<typeof postgres>;
  let org: string;
  let member: string;
  let loner: string;
  const email = `Mixed.${randomUUID()}@Test.Local`;
  const lonerEmail = `loner-${randomUUID()}@test.local`;
  const sub = `sub-${randomUUID()}`;

  beforeAll(async () => {
    sql = postgres(DATABASE_URL as string, { max: 2, prepare: false });
    const [o] = await sql<{ id: string }[]>`INSERT INTO hub.organization (name, slug, industry) VALUES ('id A', ${`id-a-${randomUUID()}`}, 'it') RETURNING id`;
    org = o!.id;
    const users = await sql<{ id: string }[]>`INSERT INTO hub."user" (email) VALUES (${email}), (${lonerEmail}) RETURNING id`;
    member = users[0]!.id;
    loner = users[1]!.id;
    await sql`INSERT INTO hub.membership (tenant_id, user_id, status) VALUES (${org}, ${member}, 'active')`;
  });

  afterAll(async () => {
    if (!sql) return;
    if (org) {
      await sql`DELETE FROM hub.session WHERE user_id IN (${member}, ${loner})`;
      await sql`DELETE FROM hub.account WHERE user_id IN (${member}, ${loner})`;
      await sql`DELETE FROM hub.membership WHERE tenant_id = ${org}`;
      await sql`DELETE FROM hub."user" WHERE id IN (${member}, ${loner})`;
      await sql`DELETE FROM hub.organization WHERE id = ${org}`;
    }
    await sql.end({ timeout: 5 });
  });

  it('finds a user by id and by email case-insensitively', async () => {
    expect((await findUserById(member))?.email).toBe(email);
    expect((await findUserByEmail(email.toLowerCase()))?.id).toBe(member);
    expect(await findUserByEmail('nobody@test.local')).toBeNull();
  });

  it('knows who has an active membership anywhere', async () => {
    expect(await hasAnyActiveMembership(member)).toBe(true);
    expect(await hasAnyActiveMembership(loner)).toBe(false);
  });

  it('links an identity once: account row + user columns, and finds it afterwards', async () => {
    expect(await hasLinkedIdentity(member)).toBe(false);
    expect(await findUserIdByAccount('microsoft-entra-id', sub)).toBeNull();
    await linkIdentity({ userId: member, provider: 'microsoft-entra-id', providerAccountId: sub });
    expect(await hasLinkedIdentity(member)).toBe(true);
    expect(await findUserIdByAccount('microsoft-entra-id', sub)).toBe(member);
    const [u] = await sql<{ provider: string; provider_account_id: string }[]>`SELECT provider, provider_account_id FROM hub."user" WHERE id = ${member}`;
    expect(u).toEqual({ provider: 'microsoft-entra-id', provider_account_id: sub });
  });

  it('the same identity cannot be linked to a second user (unique constraint)', async () => {
    await expect(linkIdentity({ userId: loner, provider: 'microsoft-entra-id', providerAccountId: sub })).rejects.toThrow();
    expect(await hasLinkedIdentity(loner)).toBe(false);
  });

  it('creates, reads, extends and deletes a session row by token hash', async () => {
    const hash = `h-${randomUUID()}`;
    const first = new Date('2031-01-01T00:00:00Z');
    await createSessionRow({ userId: member, tokenHash: hash, expiresAt: first });
    const got = await getSessionAndUserByTokenHash(hash);
    expect(got?.session).toMatchObject({ userId: member, expiresAt: first });
    expect(got?.user.id).toBe(member);
    const later = new Date('2032-01-01T00:00:00Z');
    await updateSessionExpiry(hash, later);
    expect((await findSessionByTokenHash(hash))?.expiresAt).toEqual(later);
    await deleteSessionByTokenHash(hash);
    expect(await getSessionAndUserByTokenHash(hash)).toBeNull();
  });

  it('updating an unknown session returns false', async () => {
    expect(await updateSessionExpiry(`nope-${randomUUID()}`, new Date())).toBe(false);
  });

  it('lists only the tenants where the user has an ACTIVE membership, with name and slug', async () => {
    const [b] = await sql<{ id: string; slug: string }[]>`INSERT INTO hub.organization (name, slug, industry) VALUES ('id B', ${`id-b-${randomUUID()}`}, 'it') RETURNING id, slug`;
    const [c] = await sql<{ id: string }[]>`INSERT INTO hub.organization (name, slug, industry) VALUES ('id C', ${`id-c-${randomUUID()}`}, 'it') RETURNING id`;
    await sql`INSERT INTO hub.membership (tenant_id, user_id, status) VALUES (${b!.id}, ${member}, 'active'), (${c!.id}, ${member}, 'suspended')`;
    try {
      const tenants = await listUserTenants(member);
      expect(tenants.map((t) => t.name).sort()).toEqual(['id A', 'id B']);
      expect(tenants.find((t) => t.name === 'id B')?.slug).toBe(b!.slug);
      expect(await listUserTenants(loner)).toEqual([]);
    } finally {
      await sql`DELETE FROM hub.membership WHERE tenant_id IN (${b!.id}, ${c!.id})`;
      await sql`DELETE FROM hub.organization WHERE id IN (${b!.id}, ${c!.id})`;
    }
  });
});
