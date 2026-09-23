import { eq, and, desc, sql } from 'drizzle-orm';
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

/**
 * Returns a named tenant system workflow, creating it once when absent.
 * A transaction advisory lock prevents duplicate definitions across cron ticks.
 */
export async function getOrCreateSystemWorkflow(
  db: HubDb,
  entry: Omit<NewWorkflow, 'id' | 'createdAt' | 'updatedAt'>,
): Promise<Workflow> {
  const lockKey = `${entry.tenantId}:${entry.name}`;
  await db.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${lockKey}, 0))`);
  const existing = await db
    .select()
    .from(workflow)
    .where(and(eq(workflow.tenantId, entry.tenantId), eq(workflow.name, entry.name)))
    .limit(1);
  if (existing[0]) return existing[0];
  return createWorkflow(db, entry);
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

export interface ClaimedRun {
  id: string;
  tenantId: string;
  workflowId: string;
  triggerPayload: unknown;
  /** Attempt number of THIS execution (already incremented by the claim). */
  attempts: number;
  maxAttempts: number;
}

/**
 * Claims pending runs (queued → running) using SELECT FOR UPDATE SKIP LOCKED.
 * Idempotent: two concurrent calls will not claim the same run.
 * Skips runs whose next_retry_at is still in the future (backoff window).
 * Each claim increments attempts — the returned value counts this execution.
 * Called by /api/cron/workflow-runner; uses getDb() (BYPASSRLS role) to claim across tenants.
 */
export async function claimPendingRuns(db: HubDb, limit = 5): Promise<ClaimedRun[]> {
  const rows = (await db.execute(sql`
    UPDATE hub.workflow_run
    SET status = 'running', started_at = now(), attempts = attempts + 1
    WHERE id IN (
      SELECT id FROM hub.workflow_run
      WHERE status = 'queued'
        AND (next_retry_at IS NULL OR next_retry_at <= now())
      ORDER BY created_at
      LIMIT ${limit}
      FOR UPDATE SKIP LOCKED
    )
    RETURNING id, tenant_id, workflow_id, trigger_payload, attempts, max_attempts
  `)) as Array<Record<string, unknown>>;
  return rows.map((r) => ({
    id: r['id'] as string,
    tenantId: r['tenant_id'] as string,
    workflowId: r['workflow_id'] as string,
    triggerPayload: r['trigger_payload'],
    attempts: Number(r['attempts']),
    maxAttempts: Number(r['max_attempts']),
  }));
}

/**
 * Returns a failed run to the queue for a later retry (running → queued).
 * next_retry_at gates the claim until the backoff window elapses.
 */
export async function requeueRun(
  db: HubDb,
  id: string,
  error: string,
  delaySeconds: number,
): Promise<void> {
  await db
    .update(workflowRun)
    .set({
      status: 'queued',
      error,
      nextRetryAt: new Date(Date.now() + delaySeconds * 1000),
    })
    .where(eq(workflowRun.id, id));
}

/**
 * Lists every run currently in `running`. Used by the reaper (service-role,
 * cross-tenant) to find zombies from lambdas that died mid-execution.
 * Running rows are few (≈ concurrency), so no time filter is needed here — the
 * staleness decision is made in code (classifyRun) and is unit-tested.
 */
export async function findRunningRuns(
  db: HubDb,
): Promise<Array<{ id: string; tenantId: string; attempts: number; maxAttempts: number; startedAt: Date | null }>> {
  const rows = (await db.execute(sql`
    SELECT id, tenant_id, attempts, max_attempts, started_at
    FROM hub.workflow_run
    WHERE status = 'running'
  `)) as Array<Record<string, unknown>>;
  return rows.map((r) => ({
    id: r['id'] as string,
    tenantId: r['tenant_id'] as string,
    attempts: Number(r['attempts']),
    maxAttempts: Number(r['max_attempts']),
    startedAt: r['started_at'] ? new Date(r['started_at'] as string) : null,
  }));
}

/**
 * Transitions a stale run out of `running`, guarded by `status = 'running'` so
 * two concurrent reaper ticks cannot both act on the same row (second is a no-op).
 * Returns true if this call performed the transition. Runs inside withTenant so
 * the caller can audit in the same transaction.
 */
export async function reapStaleRun(
  db: HubDb,
  id: string,
  outcome: 'requeue' | 'fail',
  error: string,
): Promise<boolean> {
  const rows =
    outcome === 'fail'
      ? ((await db.execute(sql`
          UPDATE hub.workflow_run
          SET status = 'failed', finished_at = now(), error = ${error}
          WHERE id = ${id} AND status = 'running'
          RETURNING id
        `)) as Array<Record<string, unknown>>)
      : ((await db.execute(sql`
          UPDATE hub.workflow_run
          SET status = 'queued', next_retry_at = NULL, error = ${error}
          WHERE id = ${id} AND status = 'running'
          RETURNING id
        `)) as Array<Record<string, unknown>>);
  return rows.length > 0;
}

// ── cron heartbeat / health ───────────────────────────────────────────────────

/** Upserts the singleton heartbeat row — called on every authenticated runner tick. */
export async function touchCronHeartbeat(db: HubDb): Promise<void> {
  await db.execute(sql`
    INSERT INTO hub.cron_heartbeat (id, last_tick_at) VALUES (1, now())
    ON CONFLICT (id) DO UPDATE SET last_tick_at = now()
  `);
}

export interface CronHealthSnapshot {
  lastTickAt: string | null;
  queuedRuns: number;
  oldestQueuedAgeSeconds: number | null;
}

/** Read-only snapshot for /api/health/cron. No tenant data, only counts/timestamps. */
export async function getCronHealthSnapshot(db: HubDb): Promise<CronHealthSnapshot> {
  const rows = (await db.execute(sql`
    SELECT
      (SELECT last_tick_at FROM hub.cron_heartbeat WHERE id = 1)         AS last_tick_at,
      (SELECT count(*) FROM hub.workflow_run WHERE status = 'queued')    AS queued_runs,
      (SELECT extract(epoch FROM now() - min(created_at))::bigint
         FROM hub.workflow_run WHERE status = 'queued')                  AS oldest_queued_age
  `)) as Array<Record<string, unknown>>;
  const r = rows[0] ?? {};
  return {
    lastTickAt: r['last_tick_at'] ? String(r['last_tick_at']) : null,
    queuedRuns: Number(r['queued_runs'] ?? 0),
    oldestQueuedAgeSeconds: r['oldest_queued_age'] === null || r['oldest_queued_age'] === undefined
      ? null
      : Number(r['oldest_queued_age']),
  };
}
