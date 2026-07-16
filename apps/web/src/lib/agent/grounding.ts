import type { AiUsage } from '@hub/ai';

/**
 * Grounding resolution for agent runs (ADR-005, mission B.3/B.5).
 *
 * Pure orchestration with injected deps so the DEGRADATION CONTRACT is unit-testable:
 * this function NEVER throws. Outcomes:
 *  - provider unconfigured (stub marker)      → skip grounding, `skipped: 'embeddings not configured'`
 *  - provider failure / timeout / breaker open → skip grounding, `skipped: 'embedding provider unavailable'` + reason
 *  - success                                   → context chunks + usage for the cost ledger
 *
 * The response to the user is never broken by a grounding failure — same behavior the stub had.
 */

export interface GroundingDeps {
  /** Wrapped by the caller-supplied breaker (M5 CircuitBreaker — embeddings failure domain). */
  embed: () => Promise<{ vector: number[]; usage: AiUsage }>;
  /** Tenant-scoped similarity search (RLS + explicit tenant filter). */
  retrieve: (vector: number[]) => Promise<string[]>;
  breaker: { exec<T>(fn: () => Promise<T>): Promise<T> };
}

export interface GroundingResult {
  contextChunks: string[];
  /** Non-null only for a real, billable embed call — written to ai_cost_ledger by the caller. */
  embedUsage: AiUsage | null;
  /** One structured entry for the run's `steps` log (ids/counters only, never content). */
  step: Record<string, unknown>;
}

export async function resolveGrounding(deps: GroundingDeps): Promise<GroundingResult> {
  let emb: { vector: number[]; usage: AiUsage };
  try {
    emb = await deps.breaker.exec(deps.embed);
  } catch (err) {
    // Embed itself failed (or breaker open) — nothing billable happened.
    return {
      contextChunks: [],
      embedUsage: null,
      step: {
        step: 'retrieve',
        skipped: 'embedding provider unavailable',
        reason: err instanceof Error ? err.name : 'error',
      },
    };
  }

  if (emb.usage.model === 'stub-zero-vector') {
    return { contextChunks: [], embedUsage: null, step: { step: 'retrieve', skipped: 'embeddings not configured' } };
  }

  try {
    const contextChunks = await deps.retrieve(emb.vector);
    return {
      contextChunks,
      embedUsage: emb.usage,
      step: { step: 'retrieve', chunks: contextChunks.length, model: emb.usage.model },
    };
  } catch (err) {
    // T-0607: the embed already happened and cost real tokens — its usage MUST
    // survive a retrieval failure so the caller still ledgers it. Distinct step
    // label: this is a DB/retrieval problem, not an embedding-provider one.
    return {
      contextChunks: [],
      embedUsage: emb.usage,
      step: {
        step: 'retrieve',
        skipped: 'retrieval failed',
        reason: err instanceof Error ? err.name : 'error',
      },
    };
  }
}
