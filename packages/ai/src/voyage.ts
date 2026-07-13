import type { AiUsage } from './types.js';

/**
 * Voyage AI embeddings client (ADR-005).
 *
 * Sits BEHIND the `embed()`/`embedMany()` gateway functions — feature code never imports this
 * directly (same rule as the Anthropic SDK). Errors are typed so callers can apply the M5
 * resilience pattern (CircuitBreaker + degradation to "skip grounding", never a broken response).
 *
 * - Model: `voyage-4-lite` (32K context, free tier 200M tokens). Output pinned to 1024 dims to
 *   match `hub.embedding vector(1024)` (migration 010).
 * - Timeout: fetch-native AbortSignal (real cancellation), default 15s, `EMBED_TIMEOUT_MS` override.
 * - Never log vectors or document content — token counts and statuses only.
 */

export const VOYAGE_DEFAULT_MODEL = 'voyage-4-lite';
export const EMBEDDING_DIMENSIONS = 1024;

// USD per token. voyage-4-lite list price $0.02 / 1M tokens (free tier bills $0 — we track anyway).
const VOYAGE_PRICE_PER_TOKEN = 0.02 / 1_000_000;

const VOYAGE_URL = 'https://api.voyageai.com/v1/embeddings';

export type EmbedInputType = 'query' | 'document';

export class EmbedTimeoutError extends Error {
  constructor(ms: number) {
    super(`voyage embed call timed out after ${ms}ms`);
    this.name = 'EmbedTimeoutError';
  }
}

export class EmbedHttpError extends Error {
  constructor(public readonly status: number, detail: string) {
    // detail is bounded and comes from the provider error envelope — never document content.
    super(`voyage embed call failed: HTTP ${status} — ${detail.slice(0, 200)}`);
    this.name = 'EmbedHttpError';
  }
}

export function embedTimeoutMs(): number {
  const raw = Number(process.env['EMBED_TIMEOUT_MS']);
  return Number.isFinite(raw) && raw > 0 ? raw : 15_000;
}

/** BOM + whitespace sanitization — same class of bug as ANTHROPIC_API_KEY/CRON_SECRET (9dbf89f). */
export function voyageApiKey(): string {
  const raw = process.env['VOYAGE_API_KEY'] ?? '';
  return (raw.charCodeAt(0) === 0xfeff ? raw.slice(1) : raw).trim();
}

interface VoyageResponse {
  data: Array<{ embedding: number[]; index: number }>;
  model: string;
  usage: { total_tokens: number };
}

export interface VoyageEmbedResult {
  vectors: number[][];
  usage: AiUsage;
}

/**
 * One batched call to Voyage (up to 128 inputs). Throws typed errors; the caller decides
 * degradation. `fetchImpl` is injectable for unit tests — no network in the test suite.
 */
export async function voyageEmbed(
  inputs: string[],
  opts: {
    inputType: EmbedInputType;
    model?: string;
    apiKey?: string;
    timeoutMs?: number;
    fetchImpl?: typeof fetch;
  },
): Promise<VoyageEmbedResult> {
  const apiKey = opts.apiKey ?? voyageApiKey();
  if (!apiKey) throw new Error('VOYAGE_API_KEY is required for a real embed call.');

  const model = opts.model ?? VOYAGE_DEFAULT_MODEL;
  const timeoutMs = opts.timeoutMs ?? embedTimeoutMs();
  const doFetch = opts.fetchImpl ?? fetch;

  let response: Response;
  try {
    response = await doFetch(VOYAGE_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({
        input: inputs,
        model,
        input_type: opts.inputType,
        output_dimension: EMBEDDING_DIMENSIONS,
      }),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (err) {
    // Node maps AbortSignal.timeout to a DOMException named TimeoutError (or AbortError).
    if (err instanceof Error && (err.name === 'TimeoutError' || err.name === 'AbortError')) {
      throw new EmbedTimeoutError(timeoutMs);
    }
    throw err;
  }

  if (!response.ok) {
    const detail = await response.text().catch(() => '');
    throw new EmbedHttpError(response.status, detail);
  }

  const parsed = (await response.json()) as VoyageResponse;
  const vectors = [...parsed.data]
    .sort((a, b) => a.index - b.index)
    .map((d) => d.embedding);

  if (vectors.length !== inputs.length) {
    throw new EmbedHttpError(response.status, `expected ${inputs.length} embeddings, got ${vectors.length}`);
  }

  const totalTokens = parsed.usage?.total_tokens ?? 0;
  return {
    vectors,
    usage: {
      model: parsed.model ?? model,
      promptTokens: totalTokens,
      completionTokens: 0,
      totalTokens,
      estimatedCostUsd: totalTokens * VOYAGE_PRICE_PER_TOKEN,
    },
  };
}
