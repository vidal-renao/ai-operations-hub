/**
 * Dashboard and audit-log tenant scoping against a real database (spec 0006 FR-IMP-06,
 * spec 0010 FR-CRM-12). Runs only when DATABASE_URL is set (disposable database).
 *
 * The app connects as a role with BYPASSRLS, so these queries must filter by tenant_id
 * explicitly: RLS alone does not scope them. This test runs as that same role.
 */
import { randomUUID } from 'node:crypto';
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  createCrmAccount,
  createCrmDeal,
  getCrmPipelineMetrics,
  getDashboardMetrics,
  insertAuditEntry,
  listAuditLog,
  withTenant,
} from '../index.js';

const DATABASE_URL = process.env['DATABASE_URL'];
const describeDb = DATABASE_URL ? describe : describe.skip;

describeDb('dashboard and audit scoping — real database', () => {
  let sql: ReturnType<typeof postgres>;
  let tenantA: string;
  let tenantB: string;

  beforeAll(async () => {
    sql = postgres(DATABASE_URL as string, { max: 2, prepare: false });
    const orgs = await sql<{ id: string }[]>`
      INSERT INTO hub.organization (name, slug, industry)
      VALUES ('dash A', ${`dash-a-${randomUUID()}`}, 'it'),
             ('dash B', ${`dash-b-${randomUUID()}`}, 'it')
      RETURNING id`;
    tenantA = orgs[0]!.id;
    tenantB = orgs[1]!.id;

    const accA = await withTenant(tenantA, (db) => createCrmAccount(db, tenantA, { name: 'A1' }));
    await withTenant(tenantA, (db) => createCrmDeal(db, tenantA, {
      title: 'A deal', accountId: accA.id, stage: 'lead', amount: '100', currency: 'EUR',
    }));
    const accB = await withTenant(tenantB, (db) => createCrmAccount(db, tenantB, { name: 'B1' }));
    await withTenant(tenantB, (db) => createCrmAccount(db, tenantB, { name: 'B2' }));
    await withTenant(tenantB, (db) => createCrmDeal(db, tenantB, {
      title: 'B open', accountId: accB.id, stage: 'negotiation', amount: '500', currency: 'CHF',
    }));
    await withTenant(tenantB, (db) => createCrmDeal(db, tenantB, {
      title: 'B won', accountId: accB.id, stage: 'won', amount: '900', currency: 'CHF',
    }));
    await withTenant(tenantA, (db) => insertAuditEntry(db, {
      tenantId: tenantA, actorId: 'test', action: 'test.a', entityType: 'test', entityId: 'a',
    }));
    await withTenant(tenantB, (db) => insertAuditEntry(db, {
      tenantId: tenantB, actorId: 'test', action: 'test.b', entityType: 'test', entityId: 'b',
    }));
  });

  afterAll(async () => {
    if (!sql) return;
    await sql`DELETE FROM hub.crm_deal WHERE tenant_id IN (${tenantA}, ${tenantB})`;
    await sql`DELETE FROM hub.crm_account WHERE tenant_id IN (${tenantA}, ${tenantB})`;
    await sql`DELETE FROM hub.audit_log WHERE tenant_id IN (${tenantA}, ${tenantB})`;
    await sql`DELETE FROM hub.organization WHERE id IN (${tenantA}, ${tenantB})`;
    await sql.end({ timeout: 5 });
  });

  it('CRM pipeline counts only the requested tenant', async () => {
    const a = await withTenant(tenantA, (db) => getCrmPipelineMetrics(db, tenantA));
    expect(a).toMatchObject({ openDeals: 1, wonDeals: 0, accounts: 1 });
    expect(a.openAmountByCurrency).toEqual([{ currency: 'EUR', amount: 100 }]);

    const b = await withTenant(tenantB, (db) => getCrmPipelineMetrics(db, tenantB));
    expect(b).toMatchObject({ openDeals: 1, wonDeals: 1, accounts: 2 });
    expect(b.openAmountByCurrency).toEqual([{ currency: 'CHF', amount: 500 }]);
  });

  it('operational metrics are scoped (no tickets/runs/spend for fresh tenants)', async () => {
    const m = await withTenant(tenantA, (db) => getDashboardMetrics(db, tenantA));
    expect(m.totalTickets).toBe(0);
    expect(m.workflowTotal).toBe(0);
    expect(m.aiCallsMonth).toBe(0);
  });

  it('audit log lists only the requested tenant', async () => {
    const a = await withTenant(tenantA, (db) => listAuditLog(db, tenantA, 50));
    expect(a.every((e) => e.tenantId === tenantA)).toBe(true);
    expect(a.map((e) => e.action)).toContain('test.a');
    expect(a.map((e) => e.action)).not.toContain('test.b');
  });
});
