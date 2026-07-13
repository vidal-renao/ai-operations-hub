import { describe, it, expect, vi, afterEach } from 'vitest';
import { voyageEmbed, EmbedTimeoutError, EmbedHttpError, EMBEDDING_DIMENSIONS } from './voyage.js';
import { embed } from './gateway.js';

afterEach(() => vi.unstubAllEnvs());

const okJson = (payload: unknown): Response =>
  new Response(JSON.stringify(payload), { status: 200, headers: { 'Content-Type': 'application/json' } });

function fakeFetch(response: Response): typeof fetch {
  return (async () => response) as typeof fetch;
}

describe('voyageEmbed (B.5)', () => {
  it('returns vectors sorted by index + cost-tracked usage', async () => {
    const res = okJson({
      // out of order on purpose — the client must re-sort by index
      data: [
        { embedding: [2, 2], index: 1 },
        { embedding: [1, 1], index: 0 },
      ],
      model: 'voyage-4-lite',
      usage: { total_tokens: 1_000_000 },
    });
    const out = await voyageEmbed(['a', 'b'], { inputType: 'document', apiKey: 'pa-test', fetchImpl: fakeFetch(res) });
    expect(out.vectors).toEqual([[1, 1], [2, 2]]);
    expect(out.usage.model).toBe('voyage-4-lite');
    expect(out.usage.totalTokens).toBe(1_000_000);
    expect(out.usage.estimatedCostUsd).toBeCloseTo(0.02); // $0.02 / 1M tokens
    expect(out.usage.completionTokens).toBe(0);
  });

  it('throws EmbedHttpError on 4xx with status + bounded detail', async () => {
    const res = new Response('{"detail":"invalid api key"}', { status: 401 });
    await expect(
      voyageEmbed(['a'], { inputType: 'query', apiKey: 'pa-bad', fetchImpl: fakeFetch(res) }),
    ).rejects.toMatchObject({ name: 'EmbedHttpError', status: 401 });
  });

  it('throws EmbedHttpError on 5xx', async () => {
    const res = new Response('upstream down', { status: 503 });
    await expect(
      voyageEmbed(['a'], { inputType: 'query', apiKey: 'pa-test', fetchImpl: fakeFetch(res) }),
    ).rejects.toBeInstanceOf(EmbedHttpError);
  });

  it('maps an aborted fetch to EmbedTimeoutError (real AbortSignal flow)', async () => {
    // Fake fetch that respects the abort signal and never resolves otherwise.
    const hanging: typeof fetch = ((_url: unknown, init?: RequestInit) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () =>
          reject(Object.assign(new Error('aborted'), { name: 'TimeoutError' })));
      })) as typeof fetch;
    await expect(
      voyageEmbed(['a'], { inputType: 'query', apiKey: 'pa-test', timeoutMs: 25, fetchImpl: hanging }),
    ).rejects.toBeInstanceOf(EmbedTimeoutError);
  });

  it('throws when the provider returns a different number of embeddings than inputs', async () => {
    const res = okJson({ data: [{ embedding: [1], index: 0 }], model: 'voyage-4-lite', usage: { total_tokens: 3 } });
    await expect(
      voyageEmbed(['a', 'b'], { inputType: 'document', apiKey: 'pa-test', fetchImpl: fakeFetch(res) }),
    ).rejects.toBeInstanceOf(EmbedHttpError);
  });
});

describe('embed() gateway contract', () => {
  it('without VOYAGE_API_KEY returns the stub marker + zero vector (unconfigured ≠ failure)', async () => {
    vi.stubEnv('VOYAGE_API_KEY', '');
    const out = await embed({ tenantId: 't', agentId: 'a', costTag: 'test', input: 'hello' });
    expect(out.usage.model).toBe('stub-zero-vector');
    expect(out.vector).toHaveLength(EMBEDDING_DIMENSIONS);
    expect(out.vector.every((v) => v === 0)).toBe(true);
    expect(out.usage.estimatedCostUsd).toBe(0);
  });

  it('sanitizes a BOM-prefixed key (regression: 9dbf89f class of bug)', async () => {
    vi.stubEnv('VOYAGE_API_KEY', '﻿  ');
    // BOM + whitespace only → effectively unset → stub path, not a broken header.
    const out = await embed({ tenantId: 't', agentId: 'a', costTag: 'test', input: 'x' });
    expect(out.usage.model).toBe('stub-zero-vector');
  });
});
