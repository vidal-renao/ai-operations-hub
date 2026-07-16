import { describe, it, expect } from 'vitest';
import { resolveGrounding } from './grounding';
import { CircuitBreaker } from '../workflow/llm-guard';
import type { AiUsage } from '@hub/ai';

const passthroughBreaker = { exec: <T>(fn: () => Promise<T>) => fn() };

const realUsage: AiUsage = {
  model: 'voyage-4-lite', promptTokens: 12, completionTokens: 0, totalTokens: 12, estimatedCostUsd: 0.00000024,
};
const stubUsage: AiUsage = {
  model: 'stub-zero-vector', promptTokens: 0, completionTokens: 0, totalTokens: 0, estimatedCostUsd: 0,
};

describe('resolveGrounding degradation contract (B.3/B.5 — never throws)', () => {
  it('success: returns chunks + billable usage + retrieve step', async () => {
    const out = await resolveGrounding({
      embed: async () => ({ vector: [0.1, 0.2], usage: realUsage }),
      retrieve: async () => ['chunk-1', 'chunk-2'],
      breaker: passthroughBreaker,
    });
    expect(out.contextChunks).toEqual(['chunk-1', 'chunk-2']);
    expect(out.embedUsage).toEqual(realUsage);
    expect(out.step).toMatchObject({ step: 'retrieve', chunks: 2, model: 'voyage-4-lite' });
  });

  it('stub (provider unconfigured): skips grounding, no billable usage', async () => {
    const out = await resolveGrounding({
      embed: async () => ({ vector: new Array(1024).fill(0) as number[], usage: stubUsage }),
      retrieve: async () => { throw new Error('must not be called'); },
      breaker: passthroughBreaker,
    });
    expect(out.contextChunks).toEqual([]);
    expect(out.embedUsage).toBeNull();
    expect(out.step).toMatchObject({ skipped: 'embeddings not configured' });
  });

  it('provider failure: degrades with reason, DOES NOT throw', async () => {
    const out = await resolveGrounding({
      embed: async () => { throw Object.assign(new Error('503'), { name: 'EmbedHttpError' }); },
      retrieve: async () => [],
      breaker: passthroughBreaker,
    });
    expect(out.contextChunks).toEqual([]);
    expect(out.embedUsage).toBeNull();
    expect(out.step).toMatchObject({ skipped: 'embedding provider unavailable', reason: 'EmbedHttpError' });
  });

  it('open breaker (real M5 CircuitBreaker): fails fast, degrades with LlmCircuitOpenError', async () => {
    const breaker = new CircuitBreaker(1, 60_000); // opens after 1 failure
    // Trip it.
    await resolveGrounding({
      embed: async () => { throw new Error('boom'); },
      retrieve: async () => [],
      breaker,
    });
    // Now open — embed must not even be invoked.
    let embedCalled = false;
    const out = await resolveGrounding({
      embed: async () => { embedCalled = true; return { vector: [1], usage: realUsage }; },
      retrieve: async () => ['x'],
      breaker,
    });
    expect(embedCalled).toBe(false);
    expect(out.step).toMatchObject({ skipped: 'embedding provider unavailable', reason: 'LlmCircuitOpenError' });
  });

  it('retrieve failure after a billable embed degrades WITHOUT losing the billable usage (T-0607)', async () => {
    const out = await resolveGrounding({
      embed: async () => ({ vector: [0.5], usage: realUsage }),
      retrieve: async () => { throw new Error('db unavailable'); },
      breaker: passthroughBreaker,
    });
    expect(out.contextChunks).toEqual([]);
    // The Voyage call happened and cost tokens — the caller must still ledger it.
    expect(out.embedUsage).toEqual(realUsage);
    expect(out.step).toMatchObject({ skipped: 'retrieval failed', reason: 'Error' });
  });
});
