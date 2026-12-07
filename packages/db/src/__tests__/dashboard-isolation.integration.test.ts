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
    // The tests only prove the explicit filters if RLS cannot do the job for them.
    const [me] = await sql<{ rolbypassrls: boolean }[]>`
      SELECT rolbypassrls FROM pg_roles WHERE rolname = current_user`;
    if (!me?.rolbypassrls) {
      throw new Error('DATABASE_URL must use a BYPASSRLS role (the app role); otherwise RLS masks missing filters');
    }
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
    // Operational data only for tenant B: tenant A's dashboard must not see any of it.
    await sql`INSERT INTO hub.itsm_ticket (tenant_id, title, status, priority, created_by)
              VALUES (${tenantB}, 'B open ticket', 'open', 'high', 'test'),
                     (${tenantB}, 'B closed ticket', 'closed', 'low', 'test')`;
    const [wf] = await sql<{ id: string }[]>`
      INSERT INTO hub.workflow (tenant_id, name, graph) VALUES (${tenantB}, 'B wf', '{}'::jsonb) RETURNING id`;
    await sql`INSERT INTO hub.workflow_run (tenant_id, workflow_id, status)
              VALUES (${tenantB}, ${wf!.id}, 'succeeded'), (${tenantB}, ${wf!.id}, 'failed')`;
    await sql`INSERT INTO hub.ai_cost_ledger (tenant_id, model, total_tokens, estimated_cost_usd, cost_tag)
              VALUES (${tenantB}, 'm', 100, 0.5, 'test')`;
  });

  afterAll(async () => {
    if (!sql) return;
    if (!tenantA || !tenantB) { await sql.end({ timeout: 5 }); return; }
    await sql`DELETE FROM hub.workflow_run WHERE tenant_id IN (${tenantA}, ${tenantB})`;
    await sql`DELETE FROM hub.workflow WHERE tenant_id IN (${tenantA}, ${tenantB})`;
    await sql`DELETE FROM hub.ai_cost_ledger WHERE tenant_id IN (${tenantA}, ${tenantB})`;
    await sql`DELETE FROM hub.itsm_ticket WHERE tenant_id IN (${tenantA}, ${tenantB})`;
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

  it('operational metrics are scoped per tenant', async () => {
    const m = await withTenant(tenantA, (db) => getDashboardMetrics(db, tenantA));
    expect(m).toMatchObject({
      totalTickets: 0, activeTickets: 0, workflowTotal: 0, workflowSucceeded: 0,
      workflowFailed: 0, aiCallsMonth: 0, aiSpendMonthUsd: 0,
    });
    const b = await withTenant(tenantB, (db) => getDashboardMetrics(db, tenantB));
    expect(b).toMatchObject({
      totalTickets: 2, activeTickets: 1, workflowTotal: 2, workflowSucceeded: 1,
      workflowFailed: 1, aiCallsMonth: 1, aiSpendMonthUsd: 0.5,
    });
  });

  it('audit log lists only the requested tenant', async () => {
    const a = await withTenant(tenantA, (db) => listAuditLog(db, tenantA, 50));
    expect(a.every((e) => e.tenantId === tenantA)).toBe(true);
    expect(a.map((e) => e.action)).toContain('test.a');
    expect(a.map((e) => e.action)).not.toContain('test.b');
  });
});
