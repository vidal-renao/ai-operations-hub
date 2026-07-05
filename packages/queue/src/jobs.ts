import { z } from 'zod';

/** Single queue for workflow runs. Job name = workflow id (grouping in dashboards). */
export const WORKFLOW_QUEUE = 'hub-workflow';

/**
 * Contract between the enqueue side (Vercel / tRPC) and the worker.
 * tenantId travels IN the job — the worker uses it to open the withTenant()
 * wrapper before touching any tenant data (gate M5 condition 3).
 */
export const WorkflowJobSchema = z.object({
  tenantId:   z.string().uuid(),
  workflowId: z.string().uuid(),
  runId:      z.string().uuid(),
  trigger:    z.record(z.unknown()).default({}),
});

export type WorkflowJob = z.infer<typeof WorkflowJobSchema>;
