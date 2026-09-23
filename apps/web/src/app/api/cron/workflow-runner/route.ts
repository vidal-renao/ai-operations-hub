import {
  getDb, withTenant, getWorkflow, claimPendingRuns, markRunFinished, appendRunStep,
  requeueRun, touchCronHeartbeat, findRunningRuns, reapStaleRun, audit,
} from '@hub/db';
import { executeWorkflow } from '@hub/workflow';
import { buildHandlers } from '@/lib/workflow/handlers';
import { verifyCronRequest } from '@/lib/workflow/cron-auth';
import { retryBackoffSeconds, isFinalAttempt } from '@/lib/workflow/retry';
import { classifyRun, visibilityTimeoutMs } from '@/lib/workflow/reaper';
import { runnerLog } from '@/lib/workflow/log';
import { enqueueOverdueSlaRuns } from '@/lib/workflow/sla-escalation';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const REAPER_ACTOR = 'workflow-reaper';

export async function POST(req: Request): Promise<Response> {
  // 1. HMAC over timestamp (anti-replay ±30s, constant-time compare).
  //    Signed by the pg_cron job (migration 007) with the Vault 'cron_secret'.
  if (!verifyCronRequest(req.headers, process.env['CRON_SECRET'])) {
    runnerLog('warn', 'unauthorized cron request rejected');
    return new Response('Unauthorized', { status: 401 });
  }

  // 2. Heartbeat — /api/health/cron reports 'down' when this stops advancing.
  const db = getDb();
  await touchCronHeartbeat(db);

  // 3. Reap zombies: runs left in 'running' by a dead lambda, past the visibility
  //    timeout, are requeued (attempts left) or failed permanently (stale_run).
  await reapStaleRuns(db);

  // 4. Turn newly overdue tickets into one idempotent escalation run each.
  const slaEnqueued = await enqueueOverdueSlaRuns(db);

  // 5. Claim + execute. Claim is atomic (FOR UPDATE SKIP LOCKED) and increments attempts.
  const runs = await claimPendingRuns(db, 1);

  for (const run of runs) {
    const startedMs = Date.now();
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

        if (result.status === 'failed') throw new Error(result.error ?? 'workflow failed');

        await markRunFinished(tenantDb, run.id, 'succeeded');
        runnerLog('info', 'run succeeded', {
          runId: run.id,
          tenantId: run.tenantId,
          status: 'succeeded',
          steps: result.steps.length,
          attempt: run.attempts,
          durationMs: Date.now() - startedMs,
        });
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (isFinalAttempt(run.attempts, run.maxAttempts)) {
        await markRunFinished(db, run.id, 'failed', msg);
        runnerLog('error', 'run failed permanently', {
          runId: run.id,
          tenantId: run.tenantId,
          status: 'failed',
          attempt: run.attempts,
          durationMs: Date.now() - startedMs,
          error: msg,
        });
      } else {
        const delay = retryBackoffSeconds(run.attempts);
        await requeueRun(db, run.id, msg, delay);
        runnerLog('warn', 'run requeued with backoff', {
          runId: run.id,
          tenantId: run.tenantId,
          status: 'queued',
          attempt: run.attempts,
          retryInSeconds: delay,
          error: msg,
        });
      }
    }
  }

  return Response.json({ processed: runs.length, slaEnqueued });
}

/**
 * Requeues or fails runs stuck in 'running' past the visibility timeout.
 * Each transition is guarded by status='running' (concurrency-safe) and audited
 * in the same tenant transaction.
 */
async function reapStaleRuns(db: ReturnType<typeof getDb>): Promise<void> {
  const timeoutMs = visibilityTimeoutMs();
  const now = Date.now();
  const running = await findRunningRuns(db);

  for (const run of running) {
    const decision = classifyRun(
      { status: 'running', startedAt: run.startedAt, attempts: run.attempts, maxAttempts: run.maxAttempts },
      now,
      timeoutMs,
    );
    if (decision === 'skip') continue;

    const error =
      decision === 'fail'
        ? 'stale_run: exceeded max attempts after visibility timeout'
        : 'stale_run: reclaimed after visibility timeout';

    await withTenant(run.tenantId, async (tenantDb) => {
      const reaped = await reapStaleRun(tenantDb, run.id, decision, error);
      if (!reaped) return; // another tick already handled it
      await audit(tenantDb, {
        tenantId: run.tenantId,
        actorId: REAPER_ACTOR,
        action: decision === 'fail' ? 'workflow.run.reap_failed' : 'workflow.run.reap_requeued',
        entityType: 'workflow_run',
        entityId: run.id,
        payload: { attempts: run.attempts, maxAttempts: run.maxAttempts },
      });
      runnerLog(decision === 'fail' ? 'error' : 'warn', `stale run ${decision === 'fail' ? 'failed' : 'requeued'}`, {
        runId: run.id,
        tenantId: run.tenantId,
        status: decision === 'fail' ? 'failed' : 'queued',
        attempt: run.attempts,
      });
    });
  }
}
