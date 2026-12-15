/**
 * Marketplace mutation `setOrganizationModules`: write + audit in one transaction, per-tenant isolation,
 * rejection leaves no trace. Runs only when DATABASE_URL and DATABASE_SERVICE_URL are set (disposable database).
 */
import { randomUUID } from 'node:crypto';
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { setOrganizationModules, withTenant } from '../index.js';

const DATABASE_URL = process.env['DATABASE_URL'];
const DATABASE_SERVICE_URL = process.env['DATABASE_SERVICE_URL'];
const describeDb = DATABASE_URL && DATABASE_SERVICE_URL ? describe : describe.skip;

describeDb('setOrganizationModules — real database', () => {
  let sql: ReturnType<typeof postgres>;
  let a: string;
  let b: string;

  const modulesOf = async (id: string) =>
    (await sql<{ active_modules: string[] }[]>`SELECT active_modules FROM hub.organization WHERE id = ${id}`)[0]!.active_modules;
  const auditCount = async (id: string) =>
    Number((await sql<{ n: string }[]>`SELECT count(*) AS n FROM hub.audit_log WHERE tenant_id = ${id} AND action = 'iam.org.modules'`)[0]!.n);
  const add = (id: string, moduleId: string) => withTenant(id, (db) =>
    setOrganizationModules(db, id, null, (cur) => ({ ok: true, next: [...new Set([...cur, moduleId])] }), { moduleId, activate: true }));

  beforeAll(async () => {
    sql = postgres(DATABASE_SERVICE_URL as string, { max: 2, prepare: false });
    const orgs = await sql<{ id: string }[]>`
      INSERT INTO hub.organization (name, slug, industry, active_modules)
      VALUES ('mod A', ${`mod-a-${randomUUID()}`}, 'hotel', ARRAY['hotel','crm']), ('mod B', ${`mod-b-${randomUUID()}`}, 'hotel', ARRAY['hotel','crm'])
      RETURNING id`;
    a = orgs[0]!.id;
    b = orgs[1]!.id;
  });
  afterAll(async () => { await sql.end(); });

  it('writes the new list and one audit entry with from/to', async () => {
    const r = await add(a, 'itsm');
    expect(r).toEqual({ ok: true, before: ['hotel', 'crm'], after: ['hotel', 'crm', 'itsm'] });
    expect(await modulesOf(a)).toEqual(['hotel', 'crm', 'itsm']);
    expect(await auditCount(a)).toBe(1);
    const payload = (await sql<{ payload: Record<string, unknown> }[]>`SELECT payload FROM hub.audit_log WHERE tenant_id = ${a} AND action = 'iam.org.modules'`)[0]!.payload;
    expect(payload).toMatchObject({ moduleId: 'itsm', activate: true, from: ['hotel', 'crm'], to: ['hotel', 'crm', 'itsm'] });
  });

  it('never touches another tenant (cross-tenant)', async () => {
    expect(await modulesOf(b)).toEqual(['hotel', 'crm']);
    expect(await auditCount(b)).toBe(0);
  });

  it('a no-op change writes nothing and audits nothing', async () => {
    await add(a, 'itsm');
    expect(await auditCount(a)).toBe(1);
  });

  it('a rejected decision leaves the list and the audit log untouched', async () => {
    const r = await withTenant(b, (db) =>
      setOrganizationModules(db, b, null, () => ({ ok: false, detail: 'missing_dependencies:itsm' }), { moduleId: 'msp_crm', activate: true }));
    expect(r).toEqual({ ok: false, reason: 'rejected', detail: 'missing_dependencies:itsm' });
    expect(await modulesOf(b)).toEqual(['hotel', 'crm']);
    expect(await auditCount(b)).toBe(0);
  });

  it('concurrent toggles do not lose updates (row lock)', async () => {
    await Promise.all([add(b, 'documents'), add(b, 'knowledge')]);
    expect([...(await modulesOf(b))].sort()).toEqual(['crm', 'documents', 'hotel', 'knowledge']);
  });
});
