/**
 * Provisioning of first users — real database (runs only when DATABASE_URL is set; disposable DB).
 */
import { randomUUID } from 'node:crypto';
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { applyProvisionPlan, loadProvisionState, PROVISION_ACTOR } from '../provisioning/apply.js';
import { parseProvisionFile, planProvisioning } from '../provisioning/plan.js';

const DATABASE_URL = process.env['DATABASE_URL'];
const describeDb = DATABASE_URL ? describe : describe.skip;

describeDb('provision-users — real database', () => {
  let sql: ReturnType<typeof postgres>;
  const slug = `prov-${randomUUID().slice(0, 8)}`;
  const emailA = `Prov.A.${randomUUID()}@Test.Local`;
  const emailB = `prov.b.${randomUUID()}@test.local`;
  let orgId: string;

  const plan = async (users: object[]) => {
    const { users: entries } = parseProvisionFile({ users });
    return planProvisioning(entries, await loadProvisionState(entries));
  };

  beforeAll(async () => {
    sql = postgres(DATABASE_URL!, { max: 1, ssl: DATABASE_URL!.includes('sslmode=disable') ? false : { rejectUnauthorized: false } });
    const [o] = await sql<{ id: string }[]>`INSERT INTO hub.organization (name, slug, industry, active_modules, plan) VALUES ('Prov Test', ${slug}, 'it_msp', '{}', 'free') RETURNING id`;
    orgId = o!.id;
    await sql`INSERT INTO hub.role (tenant_id, name, permissions) VALUES (${orgId}, 'Owner', ${['*']}), (${orgId}, 'Admin', ${['crm.read']})`;
  });
  afterAll(async () => {
    await sql`DELETE FROM hub."user" WHERE email IN (${emailA.toLowerCase()}, ${emailB})`;
    await sql`DELETE FROM hub.organization WHERE id = ${orgId}`;
    await sql.end();
  });

  it('creates user + active membership + audit entry (no email in the audit payload), then is idempotent', async () => {
    const p = await plan([{ email: emailA, name: 'Ana', tenantSlug: slug, role: 'Owner' }]);
    expect(p.ok).toBe(true);
    expect((await applyProvisionPlan(p)).created).toBe(1);

    const rows = await sql`SELECT m.status, r.name AS role FROM hub.membership m JOIN hub.role r ON r.id = m.role_id JOIN hub."user" u ON u.id = m.user_id WHERE m.tenant_id = ${orgId} AND u.email = ${emailA.toLowerCase()}`;
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ status: 'active', role: 'Owner' });

    const audit = await sql`SELECT actor_id, action, payload::text AS payload FROM hub.audit_log WHERE tenant_id = ${orgId}`;
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({ actor_id: PROVISION_ACTOR, action: 'iam.membership.provision' });
    expect(audit[0]!['payload']).not.toContain('test.local');

    const again = await plan([{ email: emailA, tenantSlug: slug, role: 'Owner' }]);
    expect(again.items[0]?.kind).toBe('noop');
  });

  it('never alters an existing membership (different role is a conflict) and refuses to apply it', async () => {
    const p = await plan([{ email: emailA, tenantSlug: slug, role: 'Admin' }]);
    expect(p.ok).toBe(false);
    expect(p.items[0]?.kind).toBe('conflict');
    await expect(applyProvisionPlan(p)).rejects.toThrow(/Refusing/);
    const [m] = await sql`SELECT r.name AS role FROM hub.membership m JOIN hub.role r ON r.id = m.role_id JOIN hub."user" u ON u.id = m.user_id WHERE u.email = ${emailA.toLowerCase()}`;
    expect(m!['role']).toBe('Owner');
  });

  it('a new membership for an existing user does not create a second user', async () => {
    const p = await plan([{ email: emailB, tenantSlug: slug, role: 'Admin' }]);
    await applyProvisionPlan(p);
    const users = await sql`SELECT id FROM hub."user" WHERE email = ${emailB}`;
    expect(users).toHaveLength(1);
  });
});
