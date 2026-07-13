/**
 * Resilience guard for LLM calls inside workflow handlers.
 *
 * - withTimeout: an @hub/ai call may not hang the cron tick past LLM_TIMEOUT_MS.
 * - CircuitBreaker: after `threshold` consecutive failures the circuit opens for
 *   `cooldownMs` and AI steps fail fast with a typed error instead of stacking
 *   timeouts (the failed run is requeued with backoff and retried later).
 *
 * The breaker is per lambda instance (module singleton) — good enough: the goal
 * is to stop a broken provider from burning the 60s cron window, not to share
 * state across instances.
 */

export class LlmTimeoutError extends Error {
  constructor(label: string, ms: number) {
    super(`llm call '${label}' timed out after ${ms}ms`);
    this.name = 'LlmTimeoutError';
  }
}

export class LlmCircuitOpenError extends Error {
  constructor(retryAtMs: number) {
    super(`llm circuit open — failing fast until ${new Date(retryAtMs).toISOString()}`);
    this.name = 'LlmCircuitOpenError';
  }
}

export function llmTimeoutMs(): number {
  const raw = Number(process.env['LLM_TIMEOUT_MS']);
  return Number.isFinite(raw) && raw > 0 ? raw : 30_000;
}

export async function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new LlmTimeoutError(label, ms)), ms);
  });
  try {
    return await Promise.race([promise, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

export class CircuitBreaker {
  private consecutiveFailures = 0;
  private openUntilMs = 0;

  constructor(
    private readonly threshold = 5,
    private readonly cooldownMs = 60_000,
    private readonly now: () => number = Date.now,
  ) {}

  async exec<T>(fn: () => Promise<T>): Promise<T> {
    const nowMs = this.now();
    if (nowMs < this.openUntilMs) throw new LlmCircuitOpenError(this.openUntilMs);

    try {
      const result = await fn();
      this.consecutiveFailures = 0;
      return result;
    } catch (err) {
      this.consecutiveFailures += 1;
      if (this.consecutiveFailures >= this.threshold) {
        this.openUntilMs = this.now() + this.cooldownMs;
        this.consecutiveFailures = 0;
      }
      throw err;
    }
  }
}

/** Shared breaker for all workflow LLM calls in this lambda instance. */
export const llmBreaker = new CircuitBreaker();

/**
 * Shared breaker for embedding calls (ADR-005) — same M5 mechanism, separate failure domain:
 * Voyage being down must not open the Anthropic breaker or vice versa. Timeout is handled
 * natively inside the Voyage client (AbortSignal — real cancellation), so no withTimeout here.
 */
export const embedBreaker = new CircuitBreaker();
