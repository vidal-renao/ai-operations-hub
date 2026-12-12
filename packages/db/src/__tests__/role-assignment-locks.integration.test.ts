/**
 * Assigning a role vs deleting it — real database (spec 0012 FR-ROL-09, T-0701b task 3).
 * Runs only when DATABASE_URL is set; use a disposable database.
 *
 * Integrity is already guaranteed by the foreign keys; the share lock taken when a role is assigned turns
 * what would be a raw FK violation (a 500) into a clean `role_not_found` denial. These tests hold an
 * uncommitted DELETE of the role while the assignment runs: without the lock the assignment reads the
 * role as still existing and then fails inside Postgres.
 */
import { randomUUID } from 'node:crypto';
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { InvitationDeniedError, InviteInputSchema, changeMember, createInvitation, withTenant } from '../index.js';

const DATABASE_URL = process.env['DATABASE_URL'];
const describeDb = DATABASE_URL ? describe : describe.skip;

describeDb('role assignment vs role deletion', () => {
  let sql: ReturnType<typeof postgres>;
  let A: string;
  let ownerRole: string;
  let memberId: string;
  const tag = randomUUID().slice(0, 8);
  const actor = { userId: null, permissions: ['*'] as readonly string[] };

  const mkRole = async (name: string) =>
    (await sql<{ id: string }[]>`INSERT INTO hub.role (tenant_id, name, permissions) VALUES (${A}, ${name}, ${['crm.record.view']}) RETURNING id`)[0]!.id;

  /** Deletes the role in an open transaction, runs `during`, then commits the delete. */
  async function whileRoleIsBeingDeleted<T>(roleId: string, during: () => Promise<T>): Promise<T> {
    let deleted!: () => void;
    const ready = new Promise<void>((r) => { deleted = r; });
    let commit!: () => void;
    const gate = new Promise<void>((r) => { commit = r; });
    const deleter = sql.begin(async (tx) => {
      await tx`DELETE FROM hub.role WHERE id = ${roleId}`;
      deleted();
      await gate;
    });
    await ready;
    const pending = during();
    const settled = pending.then(() => 'done', () => 'done');
    await Promise.race([settled, new Promise((r) => setTimeout(r, 300))]);
    commit();
    await deleter;
    return pending;
  }

  beforeAll(async () => {
    sql = postgres(DATABASE_URL as string, { max: 6, prepare: false });
    A = (await sql<{ id: string }[]>`INSERT INTO hub.organization (name, slug, industry) VALUES ('lock A', ${`lock-a-${tag}`}, 'it') RETURNING id`)[0]!.id;
    ownerRole = (await sql<{ id: string }[]>`INSERT INTO hub.role (tenant_id, name, permissions) VALUES (${A}, 'Owner', ${['*']}) RETURNING id`)[0]!.id;
    const u = (await sql<{ id: string }[]>`INSERT INTO hub."user" (email) VALUES (${`m.${tag}@test.local`}) RETURNING id`)[0]!.id;
    const o = (await sql<{ id: string }[]>`INSERT INTO hub."user" (email) VALUES (${`o.${tag}@test.local`}) RETURNING id`)[0]!.id;
    await sql`INSERT INTO hub.membership (tenant_id, user_id, role_id, status) VALUES (${A}, ${o}, ${ownerRole}, 'active')`;
    memberId = (await sql<{ id: string }[]>`INSERT INTO hub.membership (tenant_id, user_id, role_id, status) VALUES (${A}, ${u}, ${null}, 'active') RETURNING id`)[0]!.id;
  });

  afterAll(async () => {
    await sql`DELETE FROM hub.organization WHERE id = ${A}`;
    await sql`DELETE FROM hub."user" WHERE email LIKE ${`%.${tag}@test.local`}`;
    await sql.end();
  });

  it('createInvitation: a role deleted in flight is a clean role_not_found, not a foreign-key error', async () => {
    const r = await mkRole(`inv-${tag}`);
    const outcome = await whileRoleIsBeingDeleted(r, () =>
      withTenant(A, (db) => createInvitation(db, A, actor, InviteInputSchema.parse({ email: `x.${tag}@test.local`, roleId: r }), { maxPerMinute: 1000 }))
        .then(() => null, (e: unknown) => e));
    expect(outcome).toBeInstanceOf(InvitationDeniedError);
    expect(outcome).toMatchObject({ code: 'NOT_FOUND', reason: 'role_not_found' });
    expect((await sql`SELECT 1 FROM hub.invitation WHERE tenant_id = ${A}`).length).toBe(0);
  });

  it('changeMember(set_role): a role deleted in flight is a clean role_not_found, not a foreign-key error', async () => {
    const r = await mkRole(`mem-${tag}`);
    const outcome = await whileRoleIsBeingDeleted(r, () =>
      withTenant(A, (db) => changeMember(db, A, actor, memberId, { type: 'set_role', roleId: r })).then(() => null, (e: unknown) => e));
    expect(outcome).toBeInstanceOf(InvitationDeniedError);
    expect(outcome).toMatchObject({ code: 'NOT_FOUND', reason: 'role_not_found' });
    expect((await sql`SELECT role_id FROM hub.membership WHERE id = ${memberId}`)[0]!['role_id']).toBeNull();
  });
});
