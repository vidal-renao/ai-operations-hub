/**
 * Structured one-line JSON logging for the workflow runner.
 * Grep-able in Vercel logs: `{"src":"workflow-runner",...}`.
 * Never include PII or ticket content — ids, statuses and durations only.
 */

export interface RunnerLogFields {
  runId?: string;
  tenantId?: string;
  stepId?: string;
  status?: string;
  steps?: number;
  attempt?: number;
  durationMs?: number;
  [key: string]: unknown;
}

export function runnerLog(level: 'info' | 'warn' | 'error', msg: string, fields: RunnerLogFields = {}): void {
  const line = JSON.stringify({ ts: new Date().toISOString(), level, src: 'workflow-runner', msg, ...fields });
  if (level === 'error') console.error(line);
  else console.log(line);
}
