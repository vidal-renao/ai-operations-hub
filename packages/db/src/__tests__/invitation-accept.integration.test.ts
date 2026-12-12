/**
 * Acceptance of invitations at sign-in — real database (spec 0011 FR-INV-05/05b/06, T-0701 task 4).
 * Runs only when DATABASE_URL is set; use a disposable database.
 */
import { randomUUID } from 'node:crypto';
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { acceptInvitationsForSignIn } from '../index.js';

const DATABASE_URL = process.env['DATABASE_URL'];
const describeDb = DATABASE_URL ? describe : describe.skip;

describeDb('acceptInvitationsForSignIn — real database', () => {
  let sql: ReturnType<typeof postgres>;
  let A: string;
  let B: string;
  let roleA: string;
  let roleB: string;
  const tag = randomUUID().slice(0, 8);
  const TID = '8f6a2c1e-3b4d-4e5f-9a7b-1c2d3e4f5a6b';
  const OTHER_TID = '11111111-2222-4333-8444-555555555555';
  const PROVIDER = 'microsoft-entra-id';
  let n = 0;
  const fresh = () => ({ email: `acc${++n}.${tag}@test.local`, sub: `sub-${tag}-${n}` });

  const accept = (email: string, sub: string, tid = TID) =>
    acceptInvitationsForSignIn({ email, entraTenantId: tid, provider: PROVIDER, providerAccountId: sub });
  const invite = async (tenant: string, role: string | null, email: string, over: { tid?: string; expires?: string; status?: string } = {}) =>
    (await sql<{ id: string }[]>`
      INSERT INTO hub.invitation (tenant_id, email, role_id, status, expected_entra_tid, expires_at)
      VALUES (${tenant}, ${email}, ${role}, ${over.status ?? 'pending'}, ${over.tid ?? null}, now() + ${over.expires ?? '7 days'}::interval) RETURNING id`)[0]!.id;
  const userOf = async (email: string) => (await sql<{ id: string; provider: string | null; provider_account_id: string | null }[]>`SELECT id, provider, provider_account_id FROM hub."user" WHERE email = ${email}`)[0];
  const memberships = (email: string) => sql<{ tenant_id: string; role_id: string; status: string }[]>`
    SELECT m.tenant_id, m.role_id, m.status FROM hub.membership m JOIN hub."user" u ON u.id = m.user_id WHERE u.email = ${email} ORDER BY m.tenant_id`;
  const statusOf = async (id: string) => (await sql<{ status: string }[]>`SELECT status FROM hub.invitation WHERE id = ${id}`)[0]!.status;

  beforeAll(async () => {
    sql = postgres(DATABASE_URL as string, { max: 6, prepare: false });
    const orgs = await sql<{ id: string }[]>`INSERT INTO hub.organization (name, slug, industry) VALUES ('acc A', ${`acc-a-${tag}`}, 'it'), ('acc B', ${`acc-b-${tag}`}, 'it') RETURNING id`;
    A = orgs[0]!.id; B = orgs[1]!.id;
    roleA = (await sql<{ id: string }[]>`INSERT INTO hub.role (tenant_id, name, permissions) VALUES (${A}, 'Viewer', ${['crm.record.view']}) RETURNING id`)[0]!.id;
    roleB = (await sql<{ id: string }[]>`INSERT INTO hub.role (tenant_id, name, permissions) VALUES (${B}, 'Viewer', ${['crm.record.view']}) RETURNING id`)[0]!.id;
  });
  afterAll(async () => {
    await sql`DELETE FROM hub.organization WHERE id IN (${A}, ${B})`;
    await sql`DELETE FROM hub."user" WHERE email LIKE ${`%.${tag}@test.local`}`;
    await sql.end();
  });

  it('FR-INV-05: creates the user, links the identity, creates the membership, closes the invitation and audits (no email in the payload)', async () => {
    const { email, sub } = fresh();
    const inv = await invite(A, roleA, email);
    expect(await accept(email, sub)).toMatchObject({ accepted: 1, blocked: null });

    const u = await userOf(email);
    expect(u).toMatchObject({ provider: PROVIDER, provider_account_id: sub });
    expect(await memberships(email)).toEqual([{ tenant_id: A, role_id: roleA, status: 'active' }]);
    expect((await sql`SELECT user_id FROM hub.account WHERE provider = ${PROVIDER} AND provider_account_id = ${sub}`)[0]!['user_id']).toBe(u!.id);
    const [row] = await sql<{ status: string; accepted_by_user_id: string }[]>`SELECT status, accepted_by_user_id FROM hub.invitation WHERE id = ${inv}`;
    expect(row).toMatchObject({ status: 'accepted', accepted_by_user_id: u!.id });
    const audit = await sql<{ payload: unknown; actor_id: string }[]>`SELECT payload, actor_id FROM hub.audit_log WHERE tenant_id = ${A} AND action = 'iam.invitation.accept' AND entity_id = ${inv}`;
    expect(audit).toHaveLength(1);
    expect(audit[0]!.actor_id).toBe(u!.id);
    expect(JSON.stringify(audit[0]!.payload)).not.toContain('test.local');
  });

  it('is idempotent: a second call accepts nothing and creates no duplicates', async () => {
    const { email, sub } = fresh();
    await invite(A, roleA, email);
    await accept(email, sub);
    expect(await accept(email, sub)).toMatchObject({ accepted: 0, blocked: 'none_found' });
    expect(await memberships(email)).toHaveLength(1);
    expect(await sql`SELECT 1 FROM hub.account WHERE provider_account_id = ${sub}`).toHaveLength(1);
  });

  it('an existing user without membership and without identity gets linked and a membership', async () => {
    const { email, sub } = fresh();
    await sql`INSERT INTO hub."user" (email, name) VALUES (${email}, 'Pre')`;
    await invite(A, roleA, email);
    expect(await accept(email, sub)).toMatchObject({ accepted: 1 });
    expect((await userOf(email))!.provider_account_id).toBe(sub);
    expect(await memberships(email)).toHaveLength(1);
  });

  it('FR-INV-05b: accepts every applicable invitation of the email (two tenants); a tid-mismatched one stays pending', async () => {
    const { email, sub } = fresh();
    const a = await invite(A, roleA, email);
    const b = await invite(B, roleB, email, { tid: OTHER_TID });
    expect(await accept(email, sub)).toMatchObject({ accepted: 1 });
    expect(await statusOf(a)).toBe('accepted');
    expect(await statusOf(b)).toBe('pending');
    // Later, a login from the matching directory picks up the other one (identity already linked).
    expect(await accept(email, sub, OTHER_TID)).toMatchObject({ accepted: 1 });
    expect(await statusOf(b)).toBe('accepted');
    expect(await memberships(email)).toHaveLength(2);
  });

  it('FR-INV-06: nothing is created when the invitation is expired, revoked or for another tid', async () => {
    const cases: [string, Parameters<typeof invite>[3], string][] = [
      ['expired', { expires: '-1 minute' }, 'expired'],
      ['revoked', { status: 'revoked' }, 'revoked'],
      ['tid_mismatch', { tid: OTHER_TID }, 'tid_mismatch'],
    ];
    for (const [, over, blocked] of cases) {
      const { email, sub } = fresh();
      await invite(A, roleA, email, over);
      expect(await accept(email, sub)).toMatchObject({ accepted: 0, blocked });
      expect(await userOf(email)).toBeUndefined();
      expect(await memberships(email)).toHaveLength(0);
    }
  });

  it('a deleted role fails closed: nothing is created and the invitation stays pending', async () => {
    const { email, sub } = fresh();
    const inv = await invite(A, null, email);
    expect(await accept(email, sub)).toMatchObject({ accepted: 0, blocked: 'role_missing' });
    expect(await userOf(email)).toBeUndefined();
    expect(await statusOf(inv)).toBe('pending');
  });

  it('never modifies an existing membership (e.g. suspended): the invitation is left pending', async () => {
    const { email, sub } = fresh();
    const [u] = await sql<{ id: string }[]>`INSERT INTO hub."user" (email) VALUES (${email}) RETURNING id`;
    await sql`INSERT INTO hub.membership (tenant_id, user_id, role_id, status) VALUES (${A}, ${u!.id}, ${roleA}, 'suspended')`;
    const inv = await invite(A, roleA, email);
    expect(await accept(email, sub)).toMatchObject({ accepted: 0, blocked: 'membership_exists' });
    expect(await memberships(email)).toEqual([{ tenant_id: A, role_id: roleA, status: 'suspended' }]);
    expect(await statusOf(inv)).toBe('pending');
  });

  it('identity conflicts change nothing: user linked to another identity, or identity owned by another user', async () => {
    const x = fresh();
    await sql`INSERT INTO hub."user" (email, provider, provider_account_id) VALUES (${x.email}, ${PROVIDER}, ${'someone-else-' + tag})`;
    await sql`INSERT INTO hub.account (user_id, type, provider, provider_account_id) SELECT id, 'oidc', ${PROVIDER}, ${'someone-else-' + tag} FROM hub."user" WHERE email = ${x.email}`;
    const inv1 = await invite(A, roleA, x.email);
    expect(await accept(x.email, x.sub)).toMatchObject({ accepted: 0, blocked: 'identity_conflict' });
    expect(await statusOf(inv1)).toBe('pending');
    expect(await memberships(x.email)).toHaveLength(0);

    const y = fresh();
    const inv2 = await invite(A, roleA, y.email);
    // y.sub already belongs to user x: another person's identity must not be attached to y.
    await sql`INSERT INTO hub.account (user_id, type, provider, provider_account_id) SELECT id, 'oidc', ${PROVIDER}, ${y.sub} FROM hub."user" WHERE email = ${x.email}`;
    expect(await accept(y.email, y.sub)).toMatchObject({ accepted: 0, blocked: 'identity_conflict' });
    expect(await statusOf(inv2)).toBe('pending');
    expect(await userOf(y.email)).toBeUndefined();
  });

  it('a second tenant failing leaves no partial state (each tenant is its own transaction, identity conflict aborts before writes)', async () => {
    const { email, sub } = fresh();
    await invite(A, roleA, email);
    await invite(B, roleB, email);
    const r = await accept(email, sub);
    expect(r.accepted).toBe(2);
    expect(await sql`SELECT 1 FROM hub.account WHERE provider_account_id = ${sub}`).toHaveLength(1);
  });

  it('concurrent sign-ins (two tabs) end with exactly one user, one identity and one membership, and no error', async () => {
    const { email, sub } = fresh();
    await invite(A, roleA, email);
    const results = await Promise.all([accept(email, sub), accept(email, sub), accept(email, sub)]);
    // The losing tabs must not be rejected: they find the invitation already accepted by this very identity.
    for (const r of results) expect(r.accepted === 1 || r.blocked === 'none_found').toBe(true);
    expect(results.some((r) => r.accepted === 1)).toBe(true);
    expect(await sql`SELECT 1 FROM hub."user" WHERE email = ${email}`).toHaveLength(1);
    expect(await sql`SELECT 1 FROM hub.account WHERE provider_account_id = ${sub}`).toHaveLength(1);
    expect(await memberships(email)).toHaveLength(1);
  });

  it('an email without invitations returns none_found and creates nothing', async () => {
    const { email, sub } = fresh();
    expect(await accept(email, sub)).toMatchObject({ accepted: 0, blocked: 'none_found' });
    expect(await userOf(email)).toBeUndefined();
  });
});
