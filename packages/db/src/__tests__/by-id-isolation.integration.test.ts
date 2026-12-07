/**
 * By-id lookups must be tenant-scoped even though the app role has BYPASSRLS
 * (so RLS alone would not stop tenant B reading or mutating tenant A's row by id).
 * Runs only when DATABASE_URL is set (disposable database).
 */
import { randomUUID } from 'node:crypto';
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  addComment, appendRunStep, archiveAgent, createAgent, createTicket, createWorkflow, createWorkflowRun,
  getWorkflowRun, markRunFinished, requeueRun, reapStaleRun, createAsset, getAgent, getTicket,
  getWorkflow, getAgentRunStats, listAgentRuns, listComments, listWorkflowRuns, updateAgent,
  updateTicket, updateWorkflow, withTenant, listTenantMembers, listTenantRoles,
} from '../index.js';

const DATABASE_URL = process.env['DATABASE_URL'];
const describeDb = DATABASE_URL ? describe : describe.skip;

describeDb('by-id lookups are tenant-scoped — real database', () => {
  let sql: ReturnType<typeof postgres>;
  let a: string;
  let b: string;
  let ticketId: string;
  let agentId: string;
  let workflowId: string;

  beforeAll(async () => {
    sql = postgres(DATABASE_URL as string, { max: 2, prepare: false });
    const [me] = await sql<{ rolbypassrls: boolean }[]>`
      SELECT rolbypassrls FROM pg_roles WHERE rolname = current_user`;
    if (!me?.rolbypassrls) {
      throw new Error('DATABASE_URL must use a BYPASSRLS role (the app role); otherwise RLS masks missing filters');
    }
    const orgs = await sql<{ id: string }[]>`
      INSERT INTO hub.organization (name, slug, industry)
      VALUES ('byid A', ${`byid-a-${randomUUID()}`}, 'it'), ('byid B', ${`byid-b-${randomUUID()}`}, 'it')
      RETURNING id`;
    a = orgs[0]!.id;
    b = orgs[1]!.id;
    ticketId = (await withTenant(a, (db) => createTicket(db, {
      tenantId: a, title: 'T', description: null, status: 'open', priority: 'low', assigneeId: null, assetId: null, createdBy: 'test',
    } as never))).id;
    agentId = (await withTenant(a, (db) => createAgent(db, { tenantId: a, name: 'Ag' }))).id;
    workflowId = (await withTenant(a, (db) => createWorkflow(db, { tenantId: a, name: 'Wf', graph: {} }))).id;
  });

  afterAll(async () => {
    if (!sql) return;
    if (!a || !b) { await sql.end({ timeout: 5 }); return; }
    await sql`DELETE FROM hub.workflow_run WHERE tenant_id IN (${a}, ${b})`;
    await sql`DELETE FROM hub.itsm_asset WHERE tenant_id IN (${a}, ${b})`;
    await sql`DELETE FROM hub.itsm_comment WHERE tenant_id IN (${a}, ${b})`;
    await sql`DELETE FROM hub.itsm_ticket WHERE tenant_id IN (${a}, ${b})`;
    await sql`DELETE FROM hub.ai_agent WHERE tenant_id IN (${a}, ${b})`;
    await sql`DELETE FROM hub.workflow WHERE tenant_id IN (${a}, ${b})`;
    await sql`DELETE FROM hub.organization WHERE id IN (${a}, ${b})`;
    await sql.end({ timeout: 5 });
  });

  it('owner tenant can read its rows', async () => {
    expect(await withTenant(a, (db) => getTicket(db, a, ticketId))).not.toBeNull();
    expect(await withTenant(a, (db) => getAgent(db, a, agentId))).toBeDefined();
    expect(await withTenant(a, (db) => getWorkflow(db, a, workflowId))).toBeDefined();
  });

  it('another tenant cannot read by id', async () => {
    expect(await withTenant(b, (db) => getTicket(db, b, ticketId))).toBeNull();
    expect(await withTenant(b, (db) => getAgent(db, b, agentId))).toBeUndefined();
    expect(await withTenant(b, (db) => getWorkflow(db, b, workflowId))).toBeUndefined();
  });

  it('another tenant cannot list children or stats', async () => {
    expect(await withTenant(b, (db) => listComments(db, b, ticketId))).toEqual([]);
    expect(await withTenant(b, (db) => listAgentRuns(db, b, agentId))).toEqual([]);
    expect(await withTenant(b, (db) => listWorkflowRuns(db, b, workflowId))).toEqual([]);
    expect((await withTenant(b, (db) => getAgentRunStats(db, b, agentId))).runs).toBe(0);
  });

  it('another tenant cannot mutate by id', async () => {
    await expect(withTenant(b, (db) => updateTicket(db, b, ticketId, { title: 'x' }))).rejects.toThrow(/ticket not found/);
    await expect(withTenant(b, (db) => updateWorkflow(db, b, workflowId, { name: 'x' }))).rejects.toThrow(/workflow not found/);
    // updateAgent/archiveAgent do not throw on a miss: they return no row. The assertion that
    // matters is that tenant A's row is untouched.
    await withTenant(b, (db) => updateAgent(db, b, agentId, { name: 'x' })).catch(() => undefined);
    await withTenant(b, (db) => archiveAgent(db, b, agentId)).catch(() => undefined);
    const agent = await withTenant(a, (db) => getAgent(db, a, agentId));
    expect(agent?.name).toBe('Ag');
    expect(agent?.status).toBe('draft');
    const ticket = await withTenant(a, (db) => getTicket(db, a, ticketId));
    expect(ticket?.title).toBe('T');
  });

  it('another tenant cannot comment on a ticket it does not own', async () => {
    await expect(withTenant(b, (db) => addComment(db, { tenantId: b, ticketId, authorId: 'x', body: 'hi' })))
      .rejects.toThrow(/ticket not found/);
    expect(await withTenant(a, (db) => listComments(db, a, ticketId))).toEqual([]);
  });

  it('members and roles list only the requested tenant', async () => {
    const [u] = await sql<{ id: string }[]>`
      INSERT INTO hub."user" (email, name) VALUES (${`m-${randomUUID()}@byid.demo`}, 'Member A') RETURNING id`;
    const [r] = await sql<{ id: string }[]>`
      INSERT INTO hub.role (tenant_id, name, permissions) VALUES (${a}, 'Role A', ARRAY['x.y']) RETURNING id`;
    await sql`INSERT INTO hub.membership (tenant_id, user_id, role_id, status) VALUES (${a}, ${u!.id}, ${r!.id}, 'active')`;
    try {
      const ma = await withTenant(a, (db) => listTenantMembers(db, a));
      expect(ma.map((m) => m.userId)).toContain(u!.id);
      expect(ma.find((m) => m.userId === u!.id)?.roleName).toBe('Role A');
      expect(await withTenant(b, (db) => listTenantMembers(db, b))).toEqual([]);
      expect((await withTenant(a, (db) => listTenantRoles(db, a))).map((x) => x.name)).toContain('Role A');
      expect(await withTenant(b, (db) => listTenantRoles(db, b))).toEqual([]);
    } finally {
      await sql`DELETE FROM hub.membership WHERE tenant_id = ${a}`;
      await sql`DELETE FROM hub.role WHERE tenant_id = ${a}`;
      await sql`DELETE FROM hub."user" WHERE id = ${u!.id}`;
    }
  });

  it('another tenant cannot mutate a workflow run by id', async () => {
    const run = await withTenant(a, (db) => createWorkflowRun(db, { tenantId: a, workflowId, status: 'running' }));
    await withTenant(b, (db) => markRunFinished(db, b, run.id, 'failed', 'x'));
    await withTenant(b, (db) => appendRunStep(db, b, run.id, { n: 1 }));
    await withTenant(b, (db) => requeueRun(db, b, run.id, 'x', 60));
    expect(await withTenant(b, (db) => reapStaleRun(db, b, run.id, 'fail', 'x'))).toBe(false);
    expect(await withTenant(b, (db) => getWorkflowRun(db, b, run.id))).toBeUndefined();
    const after = await withTenant(a, (db) => getWorkflowRun(db, a, run.id));
    expect(after?.status).toBe('running');
    expect(after?.error).toBeNull();
    expect(after?.steps).toEqual([]);
    // positive control: the owner tenant can reap it
    expect(await withTenant(a, (db) => reapStaleRun(db, a, run.id, 'fail', 'stale'))).toBe(true);
  });

  it('a ticket cannot reference an asset of another tenant', async () => {
    const asset = await withTenant(a, (db) => createAsset(db, { tenantId: a, name: 'Asset A' }));
    await expect(withTenant(b, (db) => createTicket(db, {
      tenantId: b, title: 'x', description: null, status: 'open', priority: 'low',
      assigneeId: null, assetId: asset.id, createdBy: 'test',
    } as never))).rejects.toThrow(/asset not found/);
  });
});
