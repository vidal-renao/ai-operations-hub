/**
 * Structured one-line JSON logging for the workflow runner.
 * Grep-able in Vercel logs: `{"src":"workflow-runner",...}`.
 * Never include PII or ticket content — ids, statuses and durations only.
 */
import { serializeErrorMetadata } from '../log';

export interface RunnerLogFields {
  runId?: string;
  tenantId?: string;
  stepId?: string;
  status?: string;
  steps?: number;
  attempt?: number;
  durationMs?: number;
  retryInSeconds?: number;
  err?: unknown;
}

export function runnerLog(level: 'info' | 'warn' | 'error', msg: string, fields: RunnerLogFields = {}): void {
  const line = JSON.stringify({
    ts: new Date().toISOString(), level, src: 'workflow-runner', msg,
    runId: fields.runId, tenantId: fields.tenantId, stepId: fields.stepId,
    status: fields.status, steps: fields.steps, attempt: fields.attempt,
    durationMs: fields.durationMs, retryInSeconds: fields.retryInSeconds,
    err: serializeErrorMetadata(fields.err),
  });
  if (level === 'error') console.error(line);
  else console.log(line);
}
