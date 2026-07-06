/**
 * Retry policy for the Postgres workflow queue.
 *
 * A claimed run that fails is requeued with exponential backoff until its
 * attempts budget (workflow_run.max_attempts, default 3) is exhausted, then
 * it is marked failed permanently.
 */

const BASE_DELAY_SECONDS = 60;
const MAX_DELAY_SECONDS = 15 * 60;

/**
 * Exponential backoff: 60s, 120s, 240s, … capped at 15 min.
 * `attempt` is the attempt that just failed (1-based, as returned by claimPendingRuns).
 */
export function retryBackoffSeconds(attempt: number): number {
  const exp = Math.max(0, attempt - 1);
  return Math.min(BASE_DELAY_SECONDS * 2 ** exp, MAX_DELAY_SECONDS);
}

/** True when the run has no retries left and must be marked failed. */
export function isFinalAttempt(attempts: number, maxAttempts: number): boolean {
  return attempts >= maxAttempts;
}
