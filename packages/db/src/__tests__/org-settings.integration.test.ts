/**
 * Organisation settings against a real database (spec 0015, T-0702a task 3): defaults, edits, audit,
 * stale_settings (incl. a deterministic race), DB CHECK ranges and tenant isolation (RLS + repositories).
 * Runs only when DATABASE_URL is set; use a disposable database.
 */
import { randomUUID } from 'node:crypto';
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  InvitationDeniedError, InviteInputSchema, SettingsDeniedError, UpdateInvitationPolicyInputSchema, createInvitation, UpdateOrgNameInputSchema, getInvitationPolicy, getOrgSettings,
  updateInvitationPolicy, updateOrgName, withTenant,
} from '../index.js';

const DATABASE_URL = process.env['DATABASE_URL'];
const describeDb = DATABASE_URL ? describe : describe.skip;

describeDb('hub.org_setting + organization name (real database)', () => {
  let sql: ReturnType<typeof postgres>;
  let A: string;
  let B: string;
  const tag = randomUUID().slice(0, 8);
  const owner = { userId: null, permissions: ['*'] as readonly string[] };
  const adminOnly = { userId: null, permissions: ['platform.admin'] as readonly string[] };
  const nameInput = (name: string, expectedName: string) => UpdateOrgNameInputSchema.parse({ name, expectedName });
  const policyInput = (ttlDays: number, maxPending: number, version: string) => UpdateInvitationPolicyInputSchema.parse({ ttlDays, maxPending, version });
  const reasonOf = async (p: Promise<unknown>) => {
    const e = await p.then(() => null, (x: unknown) => x);
    expect(e).toBeInstanceOf(SettingsDeniedError);
    return (e as SettingsDeniedError).reason;
  };
  const settingRows = async (t: string) => sql<{ ttl: number; pending: number }[]>`SELECT invitation_ttl_days AS ttl, invitation_max_pending AS pending FROM hub.org_setting WHERE tenant_id = ${t}`;
  const nameOf = async (t: string) => (await sql<{ name: string }[]>`SELECT name FROM hub.organization WHERE id = ${t}`)[0]?.name;

  async function asTenantRole<T>(tenantId: string | null, fn: (tx: postgres.TransactionSql) => Promise<T>): Promise<T> {
    let result!: T;
    await sql.begin(async (tx) => {
      await tx`SET LOCAL ROLE authenticated`;
      if (tenantId) await tx`SELECT set_config('app.tenant_id', ${tenantId}, true)`;
      result = await fn(tx);
      throw new Error('__rollback__');
    }).catch((e: unknown) => {
      if (!(e instanceof Error) || e.message !== '__rollback__') throw e;
    });
    return result;
  }

  beforeAll(async () => {
    sql = postgres(DATABASE_URL as string, { max: 4, prepare: false });
    const orgs = await sql<{ id: string }[]>`
      INSERT INTO hub.organization (name, slug, industry) VALUES ('os A', ${`os-a-${tag}`}, 'it'), ('os B', ${`os-b-${tag}`}, 'it') RETURNING id`;
    A = orgs[0]!.id; B = orgs[1]!.id;
  });

  afterAll(async () => {
    await sql`DELETE FROM hub.organization WHERE id IN (${A}, ${B})`;
    await sql.end({ timeout: 5 });
  });

  it('a tenant without a row gets the defaults and reading does not write', async () => {
    const view = await withTenant(A, (db) => getOrgSettings(db, A));
    expect(view).toMatchObject({ name: 'os A', invitationTtlDays: 14, invitationMaxPending: 100, version: 'none' });
    expect(await withTenant(A, (db) => getInvitationPolicy(db, A))).toEqual({ ttlDays: 14, maxPending: 100 });
    expect(await settingRows(A)).toHaveLength(0);
  });

  it('renames the organisation, audits it and refuses stale / unchanged / unauthorised edits', async () => {
    const view = await withTenant(A, (db) => updateOrgName(db, A, owner, nameInput('  os A AG ', 'os A')));
    expect(view.name).toBe('os A AG');
    expect(await nameOf(A)).toBe('os A AG');
    const audits = await sql<{ payload: { fromName: string; toName: string } }[]>`SELECT payload FROM hub.audit_log WHERE tenant_id = ${A} AND action = 'iam.org.update'`;
    expect(audits).toHaveLength(1);
    expect(audits[0]!.payload).toEqual({ fromName: 'os A', toName: 'os A AG' });

    expect(await reasonOf(withTenant(A, (db) => updateOrgName(db, A, owner, nameInput('os A X', 'os A'))))).toBe('stale_settings');
    expect(await reasonOf(withTenant(A, (db) => updateOrgName(db, A, owner, nameInput('os A AG', 'os A AG'))))).toBe('unchanged');
    expect(await reasonOf(withTenant(A, (db) => updateOrgName(db, A, { userId: null, permissions: ['itsm.ticket.view'] }, nameInput('hacked', 'os A AG'))))).toBe('missing_permission');
    expect(await nameOf(A)).toBe('os A AG');
  });

  it('saves the invitation policy (insert then update), audits both and returns a new version each time', async () => {
    const first = await withTenant(A, (db) => updateInvitationPolicy(db, A, owner, policyInput(7, 50, 'none')));
    expect(first).toMatchObject({ invitationTtlDays: 7, invitationMaxPending: 50 });
    expect(first.version).not.toBe('none');
    expect(await settingRows(A)).toEqual([{ ttl: 7, pending: 50 }]);
    expect(await withTenant(A, (db) => getInvitationPolicy(db, A))).toEqual({ ttlDays: 7, maxPending: 50 });

    const second = await withTenant(A, (db) => updateInvitationPolicy(db, A, owner, policyInput(30, 500, first.version)));
    expect(second.version).not.toBe(first.version);
    expect(await settingRows(A)).toEqual([{ ttl: 30, pending: 500 }]);
    const audits = await sql<{ payload: unknown }[]>`SELECT payload FROM hub.audit_log WHERE tenant_id = ${A} AND action = 'iam.org.invitation_policy' ORDER BY created_at`;
    expect(audits.map((a) => a.payload)).toEqual([
      { from: { ttlDays: 14, maxPending: 100 }, to: { ttlDays: 7, maxPending: 50 } },
      { from: { ttlDays: 7, maxPending: 50 }, to: { ttlDays: 30, maxPending: 500 } },
    ]);
  });

  it('needs platform.admin AND platform.users.manage for the policy; stale and unchanged are refused', async () => {
    const cur = await withTenant(A, (db) => getOrgSettings(db, A));
    expect(await reasonOf(withTenant(A, (db) => updateInvitationPolicy(db, A, adminOnly, policyInput(5, 5, cur.version))))).toBe('missing_permission');
    expect(await reasonOf(withTenant(A, (db) => updateInvitationPolicy(db, A, owner, policyInput(5, 5, 'none'))))).toBe('stale_settings');
    expect(await reasonOf(withTenant(A, (db) => updateInvitationPolicy(db, A, owner, policyInput(30, 500, cur.version))))).toBe('unchanged');
    expect(await settingRows(A)).toEqual([{ ttl: 30, pending: 500 }]);
  });

  it('a first save waits for a concurrent first save and then reports stale (deterministic: held organisation row lock)', async () => {
    const C = (await sql<{ id: string }[]>`INSERT INTO hub.organization (name, slug, industry) VALUES ('os C', ${`os-c-${tag}`}, 'it') RETURNING id`)[0]!.id;
    try {
      let release!: () => void;
      const gate = new Promise<void>((r) => { release = r; });
      let locked!: () => void;
      const hasLock = new Promise<void>((r) => { locked = r; });
      // Competitor: locks the organisation row, saves its policy, and only commits when released.
      const competitor = sql.begin(async (tx) => {
        await tx`SELECT 1 FROM hub.organization WHERE id = ${C} FOR UPDATE`;
        await tx`INSERT INTO hub.org_setting (tenant_id, invitation_ttl_days, invitation_max_pending) VALUES (${C}, 3, 10)`;
        locked();
        await gate;
      });
      await hasLock;
      let settled = false;
      const mine = reasonOf(withTenant(C, (db) => updateInvitationPolicy(db, C, owner, policyInput(4, 20, 'none')))).finally(() => { settled = true; });
      await new Promise((r) => setTimeout(r, 400));
      expect(settled, 'must block on the organisation row lock').toBe(false);
      release();
      await competitor;
      expect(await mine).toBe('stale_settings');
      expect(await settingRows(C)).toEqual([{ ttl: 3, pending: 10 }]);
    } finally {
      await sql`DELETE FROM hub.organization WHERE id = ${C}`;
    }
  });

  it('the database refuses out-of-range values even if the application is bypassed', async () => {
    for (const [ttl, pending] of [[0, 10], [31, 10], [7, 0], [7, 501]] as const) {
      await expect(sql`UPDATE hub.org_setting SET invitation_ttl_days = ${ttl}, invitation_max_pending = ${pending} WHERE tenant_id = ${A}`).rejects.toThrow(/check/i);
    }
  });

  describe('the policy governs new invitations (FR-ORG-03)', () => {
    let D: string;
    let roleD: string;
    const DAY = 86_400_000;
    const invite = (email: string) => withTenant(D, (db) => createInvitation(db, D, owner, InviteInputSchema.parse({ email, roleId: roleD })));
    beforeAll(async () => {
      D = (await sql<{ id: string }[]>`INSERT INTO hub.organization (name, slug, industry) VALUES ('os D', ${`os-d-${tag}`}, 'it') RETURNING id`)[0]!.id;
      roleD = (await sql<{ id: string }[]>`INSERT INTO hub.role (tenant_id, name, permissions) VALUES (${D}, 'Viewer', ${['crm.record.view']}) RETURNING id`)[0]!.id;
    });
    afterAll(async () => { await sql`DELETE FROM hub.organization WHERE id = ${D}`; });

    it('uses the defaults (14 days) without a saved policy, then the saved caducity for new ones only', async () => {
      const before = Date.now();
      const first = await invite(`p1.${tag}@test.local`);
      expect(Math.round((first.expiresAt.getTime() - before) / DAY)).toBe(14);

      const v = await withTenant(D, (db) => getOrgSettings(db, D));
      await withTenant(D, (db) => updateInvitationPolicy(db, D, owner, policyInput(2, 2, v.version)));
      const second = await invite(`p2.${tag}@test.local`);
      expect(Math.round((second.expiresAt.getTime() - Date.now()) / DAY)).toBe(2);
      const [old] = await sql<{ expires_at: Date }[]>`SELECT expires_at FROM hub.invitation WHERE id = ${first.id}`;
      expect(Math.round((old!.expires_at.getTime() - before) / DAY)).toBe(14); // existing invitation untouched
    });

    it('the saved maximum of pending invitations blocks new ones (and lowering it below the current count is allowed)', async () => {
      // 2 pending now (p1, p2) and max = 2 → the third is refused
      const e = await invite(`p3.${tag}@test.local`).then(() => null, (x: unknown) => x);
      expect(e).toBeInstanceOf(InvitationDeniedError);
      expect((e as InvitationDeniedError).reason).toBe('pending_limit');
      const v = await withTenant(D, (db) => getOrgSettings(db, D));
      await withTenant(D, (db) => updateInvitationPolicy(db, D, owner, policyInput(2, 1, v.version))); // 1 < 2 pending: allowed
      const e2 = await invite(`p4.${tag}@test.local`).then(() => null, (x: unknown) => x);
      expect((e2 as InvitationDeniedError).reason).toBe('pending_limit');
    });
  });

  describe('tenant isolation', () => {
    it('RLS: A sees only its own row; B cannot read, change or insert for A', async () => {
      expect((await asTenantRole(A, (tx) => tx`SELECT tenant_id FROM hub.org_setting`)).map((r) => r['tenant_id'])).toEqual([A]);
      expect((await asTenantRole(B, (tx) => tx`SELECT tenant_id FROM hub.org_setting WHERE tenant_id = ${A}`))).toHaveLength(0);
      expect((await asTenantRole(B, (tx) => tx`UPDATE hub.org_setting SET invitation_ttl_days = 1 WHERE tenant_id = ${A} RETURNING tenant_id`))).toHaveLength(0);
      expect((await asTenantRole(B, (tx) => tx`DELETE FROM hub.org_setting WHERE tenant_id = ${A} RETURNING tenant_id`))).toHaveLength(0);
      await expect(asTenantRole(B, (tx) => tx`INSERT INTO hub.org_setting (tenant_id) VALUES (${A}) ON CONFLICT DO NOTHING`)).rejects.toThrow();
      expect(await settingRows(A)).toEqual([{ ttl: 30, pending: 500 }]);
    });

    it('RLS fails closed with no tenant set', async () => {
      const r = await asTenantRole(null, (tx) => tx`SELECT 1 FROM hub.org_setting`).then((rows) => rows.length, () => -1);
      expect(r <= 0).toBe(true);
    });

    it('repositories: editing one tenant never changes the other', async () => {
      const bBefore = await withTenant(B, (db) => getOrgSettings(db, B));
      await withTenant(A, (db) => updateOrgName(db, A, owner, nameInput('os A 2', 'os A AG')));
      await withTenant(A, (db) => updateInvitationPolicy(db, A, owner, policyInput(2, 2, '' + 'x'))).catch(() => undefined);
      const bAfter = await withTenant(B, (db) => getOrgSettings(db, B));
      expect(bAfter).toEqual(bBefore);
      expect(await nameOf(B)).toBe('os B');
    });

    it('an unknown organisation id is org_not_found', async () => {
      const ghost = randomUUID();
      expect(await reasonOf(withTenant(ghost, (db) => getOrgSettings(db, ghost)))).toBe('org_not_found');
    });
  });
});
