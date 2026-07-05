import {
  getDb, withTenant, getWorkflow, claimPendingRuns, markRunFinished, appendRunStep,
} from '@hub/db';
import { executeWorkflow } from '@hub/workflow';
import { buildHandlers } from '@/lib/workflow/handlers';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function POST(req: Request): Promise<Response> {
  // 1. Verify CRON_SECRET (Bearer token)
  const auth = req.headers.get('Authorization') ?? '';
  const expectedAuth = `Bearer ${process.env.CRON_SECRET}`;
  if (auth !== expectedAuth) {
    return new Response('Unauthorized', { status: 401 });
  }

  // 2. Claim and process pending runs
  const db = getDb();
  const runs = await claimPendingRuns(db, 1);

  for (const run of runs) {
    try {
      await withTenant(run.tenantId, async (tenantDb) => {
        const wf = await getWorkflow(tenantDb, run.workflowId);
        if (!wf) throw new Error('workflow not found');

        const handlers = buildHandlers(
          run.tenantId,
          run.id,
          (step) => appendRunStep(tenantDb, run.id, step),
        );

        const result = await executeWorkflow(
          wf.graph,
          {
            tenantId: run.tenantId,
            runId: run.id,
            trigger: (run.triggerPayload as Record<string, unknown>) ?? {},
            outputs: {},
          },
          handlers,
        );

        await markRunFinished(tenantDb, run.id, result.status, result.error ?? undefined);
        console.log(
          `[workflow] run=${run.id} tenant=${run.tenantId} status=${result.status} steps=${result.steps.length}`,
        );
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      await markRunFinished(db, run.id, 'failed', msg);
      console.error(`[workflow] run=${run.id} failed: ${msg}`);
    }
  }

  return Response.json({ processed: runs.length });
}
