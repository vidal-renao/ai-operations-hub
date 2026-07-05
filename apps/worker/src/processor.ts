import type { Job } from 'bullmq';
import { withTenant, getWorkflow, markRunStarted, appendRunStep, markRunFinished } from '@hub/db';
import { WorkflowJobSchema } from '@hub/queue';
import { executeWorkflow } from '@hub/workflow';
import type { RunContext } from '@hub/workflow';
import { buildHandlers } from './handlers.js';

/**
 * T-0502 — Job processor.
 * tenant_id arrives in the job payload; EVERY DB touch goes through
 * withTenant() (SET LOCAL app.tenant_id) — gate M5 condition 3.
 * Each executed/skipped node is appended to workflow_run.steps — condition 2.
 */
export async function processWorkflowJob(job: Job): Promise<void> {
  const data = WorkflowJobSchema.parse(job.data);
  const { tenantId, workflowId, runId, trigger } = data;

  const wf = await withTenant(tenantId, (db) => getWorkflow(db, workflowId));
  if (!wf) {
    await withTenant(tenantId, (db) =>
      markRunFinished(db, runId, 'failed', `workflow ${workflowId} not found for tenant`),
    );
    throw new Error(`workflow ${workflowId} not found (tenant-scoped lookup)`);
  }

  await withTenant(tenantId, (db) => markRunStarted(db, runId));

  const ctx: RunContext = { tenantId, runId, trigger, outputs: {} };
  const handlers = buildHandlers({
    tenantId,
    workflowId,
    runId,
    persistStep: (step) => withTenant(tenantId, (db) => appendRunStep(db, runId, step)),
  });

  const result = await executeWorkflow(wf.graph, ctx, handlers);

  await withTenant(tenantId, (db) =>
    markRunFinished(db, runId, result.status, result.error),
  );

  console.log(
    `[workflow] run=${runId} tenant=${tenantId} status=${result.status} steps=${result.steps.length}`,
  );

  if (result.status === 'failed') {
    throw new Error(result.error ?? 'workflow run failed');
  }
}
