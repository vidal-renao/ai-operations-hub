import { eq, desc, sql } from 'drizzle-orm';
import type { HubDb } from '../client.js';
import { workflow, workflowRun } from '../schema/workflow.js';
import type { Workflow, NewWorkflow, WorkflowRun, NewWorkflowRun } from '../schema/workflow.js';

// ── workflow definitions ──────────────────────────────────────────────────────

export async function listWorkflows(db: HubDb, tenantId: string): Promise<Workflow[]> {
  return db
    .select()
    .from(workflow)
    .where(eq(workflow.tenantId, tenantId))
    .orderBy(desc(workflow.updatedAt));
}

export async function getWorkflow(db: HubDb, id: string): Promise<Workflow | undefined> {
  const rows = await db.select().from(workflow).where(eq(workflow.id, id)).limit(1);
  return rows[0];
}

export async function createWorkflow(
  db: HubDb,
  entry: Omit<NewWorkflow, 'id' | 'createdAt' | 'updatedAt'>,
): Promise<Workflow> {
  const rows = await db.insert(workflow).values(entry).returning();
  if (!rows[0]) throw new Error('createWorkflow: insert returned no row');
  return rows[0];
}

export async function updateWorkflow(
  db: HubDb,
  id: string,
  patch: Partial<Pick<Workflow, 'name' | 'description' | 'status' | 'graph'>>,
): Promise<Workflow> {
  const rows = await db
    .update(workflow)
    .set({ ...patch, updatedAt: new Date() })
    .where(eq(workflow.id, id))
    .returning();
  if (!rows[0]) throw new Error('updateWorkflow: no row updated');
  return rows[0];
}

// ── workflow runs ─────────────────────────────────────────────────────────────

export async function createWorkflowRun(
  db: HubDb,
  entry: Omit<NewWorkflowRun, 'id' | 'createdAt'>,
): Promise<WorkflowRun> {
  const rows = await db.insert(workflowRun).values(entry).returning();
  if (!rows[0]) throw new Error('createWorkflowRun: insert returned no row');
  return rows[0];
}

export async function getWorkflowRun(db: HubDb, id: string): Promise<WorkflowRun | undefined> {
  const rows = await db.select().from(workflowRun).where(eq(workflowRun.id, id)).limit(1);
  return rows[0];
}

export async function listWorkflowRuns(
  db: HubDb,
  workflowId: string,
  limit = 20,
): Promise<WorkflowRun[]> {
  return db
    .select()
    .from(workflowRun)
    .where(eq(workflowRun.workflowId, workflowId))
    .orderBy(desc(workflowRun.createdAt))
    .limit(limit);
}

/** Marks a run as started (status running + started_at). */
export async function markRunStarted(db: HubDb, id: string): Promise<void> {
  await db
    .update(workflowRun)
    .set({ status: 'running', startedAt: new Date() })
    .where(eq(workflowRun.id, id));
}

/**
 * Appends a step record to workflow_run.steps (jsonb array).
 * Called once per executed node — gate M5 condition 2.
 */
export async function appendRunStep(db: HubDb, id: string, step: unknown): Promise<void> {
  await db
    .update(workflowRun)
    .set({ steps: sql`${workflowRun.steps} || ${JSON.stringify([step])}::jsonb` })
    .where(eq(workflowRun.id, id));
}

/** Marks a run finished. Pass error text for failed runs. */
export async function markRunFinished(
  db: HubDb,
  id: string,
  status: 'succeeded' | 'failed',
  error?: string,
): Promise<void> {
  await db
    .update(workflowRun)
    .set({ status, finishedAt: new Date(), error: error ?? null })
    .where(eq(workflowRun.id, id));
}

/**
 * Claims pending runs (queued → running) using SELECT FOR UPDATE SKIP LOCKED.
 * Idempotent: two concurrent calls will not claim the same run.
 * Called by /api/cron/workflow-runner; uses getDb() (service-role) to claim across tenants.
 */
export async function claimPendingRuns(
  db: HubDb,
  limit = 5,
): Promise<Array<{ id: string; tenantId: string; workflowId: string; triggerPayload: unknown }>> {
  const rows = (await db.execute(sql`
    UPDATE hub.workflow_run
    SET status = 'running', started_at = now()
    WHERE id IN (
      SELECT id FROM hub.workflow_run
      WHERE status = 'queued'
      ORDER BY created_at
      LIMIT ${limit}
      FOR UPDATE SKIP LOCKED
    )
    RETURNING id, tenant_id, workflow_id, trigger_payload
  `)) as Array<Record<string, unknown>>;
  return rows.map((r) => ({
    id: r['id'] as string,
    tenantId: r['tenant_id'] as string,
    workflowId: r['workflow_id'] as string,
    triggerPayload: r['trigger_payload'],
  }));
}
