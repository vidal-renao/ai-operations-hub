/**
 * decideSignIn + the real database store with invitations (spec 0011, T-0701 task 4): exactly the
 * wiring of auth-handlers.ts, minus the Entra round trip. Runs only when DATABASE_URL is set.
 */
import { randomUUID } from 'node:crypto';
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  acceptInvitationsForSignIn, findActiveMemberPermissions, findUserByEmail, findUserById, findUserIdByAccount,
  hasAnyActiveMembership, hasLinkedIdentity, linkIdentity,
} from '@hub/db';
import { decideSignIn } from './auth-signin.js';

const DATABASE_URL = process.env['DATABASE_URL'];
const describeDb = DATABASE_URL ? describe : describe.skip;

const TID = '8f6a2c1e-3b4d-4e5f-9a7b-1c2d3e4f5a6b';
const OTHER_TID = '11111111-2222-4333-8444-555555555555';
const PROVIDER = 'microsoft-entra-id';

describeDb('sign-in with invitations — real database store', () => {
  let sql: ReturnType<typeof postgres>;
  let tenant: string;
  let roleId: string;
  const tag = randomUUID().slice(0, 8);
  let n = 0;

  const store = {
    findUserIdByAccount, findUserByEmail, hasLinkedIdentity, hasActiveMembership: hasAnyActiveMembership, linkIdentity,
    findUserEmail: async (id: string) => (await findUserById(id))?.email ?? null,
    acceptInvitations: acceptInvitationsForSignIn,
  };
  const login = (email: string, sub: string, tid = TID, allowed: readonly string[] = [TID]) =>
    decideSignIn({
      claims: { iss: `https://login.microsoftonline.com/${tid}/v2.0`, tid, sub, email },
      provider: PROVIDER, providerAccountId: sub, store, allowedTenantIds: allowed,
    });
  const invite = (email: string, over: { tid?: string; status?: string } = {}) => sql`
    INSERT INTO hub.invitation (tenant_id, email, role_id, status, expected_entra_tid, expires_at)
    VALUES (${tenant}, ${email}, ${roleId}, ${over.status ?? 'pending'}, ${over.tid ?? null}, now() + interval '7 days')`;
  const person = () => ({ email: `inv${++n}.${tag}@test.local`, sub: `sub-${tag}-${n}` });

  beforeAll(async () => {
    sql = postgres(DATABASE_URL as string, { max: 2, prepare: false });
    tenant = (await sql<{ id: string }[]>`INSERT INTO hub.organization (name, slug, industry) VALUES ('si', ${`si-${tag}`}, 'it') RETURNING id`)[0]!.id;
    roleId = (await sql<{ id: string }[]>`INSERT INTO hub.role (tenant_id, name, permissions) VALUES (${tenant}, 'Viewer', ${['crm.record.view']}) RETURNING id`)[0]!.id;
  });
  afterAll(async () => {
    await sql`DELETE FROM hub.organization WHERE id = ${tenant}`;
    await sql`DELETE FROM hub."user" WHERE email LIKE ${`%.${tag}@test.local`}`;
    await sql.end();
  });

  it('an invited person with no hub.user signs in, gets the invited role, and the next login is a plain linked one', async () => {
    const { email, sub } = person();
    await invite(email);
    expect(await login(email, sub)).toEqual({ allow: true, reason: 'first_link' });
    const u = await findUserByEmail(email);
    expect(await findActiveMemberPermissions(tenant, u!.id)).toEqual(['crm.record.view']);
    expect(await login(email, sub)).toEqual({ allow: true, reason: 'linked' });
  });

  it('no invitation: still rejected as unknown_user, and nothing is created', async () => {
    const { email, sub } = person();
    expect(await login(email, sub)).toEqual({ allow: false, reason: 'unknown_user' });
    expect(await findUserByEmail(email)).toBeNull();
  });

  it('an invitation never bypasses the Entra tenant allowlist', async () => {
    const { email, sub } = person();
    await invite(email);
    expect(await login(email, sub, OTHER_TID, [TID])).toEqual({ allow: false, reason: 'tenant_not_allowed' });
    expect(await findUserByEmail(email)).toBeNull();
  });

  it('expected_entra_tid: a token from another allowed directory is rejected with a specific reason', async () => {
    const { email, sub } = person();
    await invite(email, { tid: TID });
    expect(await login(email, sub, OTHER_TID, [TID, OTHER_TID])).toEqual({ allow: false, reason: 'invitation_tid_mismatch' });
    expect(await findUserByEmail(email)).toBeNull();
    expect(await login(email, sub, TID, [TID, OTHER_TID])).toEqual({ allow: true, reason: 'first_link' });
  });

  it('a revoked invitation is rejected with its own reason', async () => {
    const { email, sub } = person();
    await invite(email, { status: 'revoked' });
    expect(await login(email, sub)).toEqual({ allow: false, reason: 'invitation_revoked' });
  });

  it('a linked user invited later receives the second membership at the next login (FR-INV-05b)', async () => {
    const { email, sub } = person();
    await invite(email);
    await login(email, sub);
    const t2 = (await sql<{ id: string }[]>`INSERT INTO hub.organization (name, slug, industry) VALUES ('si2', ${`si2-${tag}-${n}`}, 'it') RETURNING id`)[0]!.id;
    const r2 = (await sql<{ id: string }[]>`INSERT INTO hub.role (tenant_id, name, permissions) VALUES (${t2}, 'Viewer', ${['crm.record.view']}) RETURNING id`)[0]!.id;
    await sql`INSERT INTO hub.invitation (tenant_id, email, role_id, expires_at) VALUES (${t2}, ${email}, ${r2}, now() + interval '7 days')`;
    expect(await login(email, sub)).toEqual({ allow: true, reason: 'linked' });
    const u = await findUserByEmail(email);
    expect(await findActiveMemberPermissions(t2, u!.id)).toEqual(['crm.record.view']);
    await sql`DELETE FROM hub.organization WHERE id = ${t2}`;
  });
});
