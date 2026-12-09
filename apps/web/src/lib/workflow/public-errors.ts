import type { WorkflowRun } from '@hub/db';

export const WORKFLOW_RUN_FAILED = 'workflow_run_failed';
export const WORKFLOW_STEP_FAILED = 'workflow_step_failed';
export const WORKFLOW_RUN_STALE = 'workflow_run_stale';

/** Exception text can include credentials or document content. Persist only a public category. */
export function sanitizeWorkflowStep<T extends { error?: unknown; status?: unknown }>(step: T): Omit<T, 'error'> & { error?: string } {
  const { error, ...rest } = step;
  return {
    ...rest,
    ...(error || step.status === 'error' ? { error: WORKFLOW_STEP_FAILED } : {}),
  };
}

/** Apply the same public contract to rows created before error redaction was introduced. */
export function serializeWorkflowRun(run: WorkflowRun): WorkflowRun {
  const stale = run.error === WORKFLOW_RUN_STALE ||
    run.error === 'stale_run: reclaimed after visibility timeout' ||
    run.error === 'stale_run: exceeded max attempts after visibility timeout';
  const error = run.error ? (stale ? WORKFLOW_RUN_STALE : WORKFLOW_RUN_FAILED) : run.error;
  const steps = Array.isArray(run.steps)
    ? run.steps
      .filter((step): step is Record<string, unknown> => step !== null && typeof step === 'object' && !Array.isArray(step))
      .map((step) => sanitizeWorkflowStep(step))
    : [];
  return { ...run, error, steps };
}
