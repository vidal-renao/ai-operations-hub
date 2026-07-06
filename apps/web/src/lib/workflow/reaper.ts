/**
 * Zombie-run reaper.
 *
 * A run claimed by a lambda that died mid-execution stays in `running` forever
 * (the queue only ever moves it out on success/failure). Each runner tick, before
 * claiming new work, we classify every `running` row: one that has exceeded the
 * visibility timeout is either requeued (attempts left) or failed permanently
 * (`stale_run`). Fresh runs are left untouched.
 */

export interface ReapCandidate {
  status: string;
  startedAt: Date | null;
  attempts: number;
  maxAttempts: number;
}

export type ReapDecision = 'skip' | 'requeue' | 'fail';

/** Default visibility timeout: a run running longer than this is presumed dead. */
export function visibilityTimeoutMs(): number {
  const raw = Number(process.env['RUN_VISIBILITY_TIMEOUT_SEC']);
  return (Number.isFinite(raw) && raw > 0 ? raw : 600) * 1000;
}

/**
 * Pure decision for a single run:
 *  - skip    → not running, or still inside the visibility window (fresh)
 *  - requeue → stale but has attempts remaining
 *  - fail    → stale and out of attempts (attempts already spent on the dead run)
 */
export function classifyRun(run: ReapCandidate, nowMs: number, timeoutMs: number): ReapDecision {
  if (run.status !== 'running' || run.startedAt === null) return 'skip';
  if (nowMs - run.startedAt.getTime() < timeoutMs) return 'skip';
  return run.attempts >= run.maxAttempts ? 'fail' : 'requeue';
}
