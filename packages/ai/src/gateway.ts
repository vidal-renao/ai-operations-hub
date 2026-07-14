import Anthropic from '@anthropic-ai/sdk';
import type {
  AiCallMeta,
  AiCompleteOptions,
  AiStreamOptions,
  AiEmbedOptions,
  AiExtractOptions,
  AiExtractDocumentOptions,
  AiUsage,
} from './types.js';
import { voyageEmbed, voyageApiKey, EMBEDDING_DIMENSIONS } from './voyage.js';

const MODEL_PRICING: Record<string, { input: number; output: number }> = {
  'claude-haiku-4-5-20251001': { input: 0.80 / 1_000_000, output: 4.00 / 1_000_000 },
  'claude-sonnet-4-6':         { input: 3.00 / 1_000_000, output: 15.00 / 1_000_000 },
  'claude-opus-4-8':           { input: 15.00 / 1_000_000, output: 75.00 / 1_000_000 },
};

const DEFAULT_MODEL = 'claude-haiku-4-5-20251001';

function getClient(): Anthropic {
  // Strip BOM + whitespace: a BOM-prefixed key (e.g. PowerShell paste) reaches
  // the x-api-key header and fetch rejects it ("ByteString … value of 65279").
  const raw = process.env['ANTHROPIC_API_KEY'] ?? '';
  const key = (raw.charCodeAt(0) === 0xfeff ? raw.slice(1) : raw).trim();
  if (!key) throw new Error('ANTHROPIC_API_KEY is required. Set it in .env.local or Vercel env vars.');
  return new Anthropic({ apiKey: key });
}

function buildUsage(
  model: string,
  promptTokens: number,
  completionTokens: number,
): AiUsage {
  const pricing = MODEL_PRICING[model] ?? MODEL_PRICING[DEFAULT_MODEL]!;
  return {
    model,
    promptTokens,
    completionTokens,
    totalTokens: promptTokens + completionTokens,
    estimatedCostUsd: promptTokens * pricing.input + completionTokens * pricing.output,
  };
}

/** Non-streaming completion. */
export async function complete(
  opts: AiCompleteOptions,
): Promise<{ text: string; usage: AiUsage }> {
  const model = opts.model ?? DEFAULT_MODEL;
  const client = getClient();

  // Build params without undefined fields (exactOptionalPropertyTypes)
  const params: Anthropic.MessageCreateParamsNonStreaming = {
    model,
    max_tokens: opts.maxTokens ?? 1024,
    messages:   opts.messages,
    ...(opts.system !== undefined ? { system: opts.system } : {}),
  };

  const response = await client.messages.create(params);

  const text = response.content
    .filter((b): b is Anthropic.TextBlock => b.type === 'text')
    .map((b) => b.text)
    .join('');

  return { text, usage: buildUsage(model, response.usage.input_tokens, response.usage.output_tokens) };
}

/** Streaming completion — calls onChunk for each token delta, resolves with final usage. */
export async function stream(opts: AiStreamOptions): Promise<AiUsage> {
  const model = opts.model ?? DEFAULT_MODEL;
  const client = getClient();

  const params: Anthropic.MessageCreateParamsNonStreaming = {
    model,
    max_tokens: opts.maxTokens ?? 1024,
    messages:   opts.messages,
    ...(opts.system !== undefined ? { system: opts.system } : {}),
  };

  const s = client.messages.stream(params);

  for await (const event of s) {
    if (
      event.type === 'content_block_delta' &&
      event.delta.type === 'text_delta'
    ) {
      opts.onChunk(event.delta.text);
    }
  }

  const final = await s.finalMessage();
  return buildUsage(model, final.usage.input_tokens, final.usage.output_tokens);
}

/**
 * Real embeddings via Voyage AI (`voyage-4-lite`, 1024 dims — ADR-005, migration 010).
 *
 * Contract preserved from the M4 stub era:
 * - `VOYAGE_API_KEY` unset → returns the zero-vector stub with `usage.model='stub-zero-vector'`.
 *   Callers already branch on that marker to skip grounding; unconfigured envs keep working.
 * - Key set → real call. Provider failures throw TYPED errors (EmbedTimeoutError/EmbedHttpError)
 *   so callers can count them in the M5 circuit breaker and degrade to skip-grounding.
 */
export async function embed(opts: AiEmbedOptions): Promise<{ vector: number[]; usage: AiUsage }> {
  if (!voyageApiKey()) {
    const usage: AiUsage = {
      model: 'stub-zero-vector',
      promptTokens: 0,
      completionTokens: 0,
      totalTokens: 0,
      estimatedCostUsd: 0,
    };
    return { vector: new Array(EMBEDDING_DIMENSIONS).fill(0) as number[], usage };
  }

  const result = await voyageEmbed([opts.input], {
    inputType: opts.inputType ?? 'query',
    ...(opts.model !== undefined ? { model: opts.model } : {}),
  });
  return { vector: result.vectors[0]!, usage: result.usage };
}

/**
 * Batched embeddings (one Voyage call for up to 128 texts) — used by indexing/reindexing paths.
 * Requires VOYAGE_API_KEY (no stub: indexing zero vectors would poison the store).
 */
export async function embedMany(
  opts: AiCallMeta & { inputs: string[]; inputType?: 'query' | 'document' },
): Promise<{ vectors: number[][]; usage: AiUsage }> {
  return voyageEmbed(opts.inputs, {
    inputType: opts.inputType ?? 'document',
    ...(opts.model !== undefined ? { model: opts.model } : {}),
  });
}

/**
 * Structured extraction FROM a document/image (M6b, ADR-004).
 *
 * Sends the file inline (base64) as a native `document`/`image` content block — Claude
 * reads PDFs and images without a separate OCR engine. Content is never persisted at the
 * provider (no Files API — ADR-004 §4). Caller enforces the ADR-004 size/page caps and
 * wraps the call in the M5 breaker+timeout.
 */
export async function extractDocument(
  opts: AiExtractDocumentOptions,
): Promise<{ data: unknown; usage: AiUsage }> {
  const model = opts.model ?? DEFAULT_MODEL;
  const client = getClient();

  const mediaBlock: Anthropic.ContentBlockParam =
    opts.media.kind === 'pdf'
      ? {
          type: 'document',
          source: { type: 'base64', media_type: 'application/pdf', data: opts.media.base64 },
        }
      : {
          type: 'image',
          source: {
            type: 'base64',
            media_type: opts.media.mediaType as Anthropic.Base64ImageSource['media_type'],
            data: opts.media.base64,
          },
        };

  const params: Anthropic.MessageCreateParamsNonStreaming = {
    model,
    max_tokens: opts.maxTokens ?? 2048,
    messages: [{ role: 'user', content: [mediaBlock, { type: 'text', text: opts.prompt }] }],
    tools: [
      {
        name:         'extract',
        description:  'Extract structured data matching the provided schema.',
        input_schema: { type: 'object', ...opts.schema } as Anthropic.Tool['input_schema'],
      },
    ],
    tool_choice: { type: 'tool', name: 'extract' },
    ...(opts.system !== undefined ? { system: opts.system } : {}),
  };

  const response = await client.messages.create(params);

  const toolUse = response.content.find(
    (b): b is Anthropic.ToolUseBlock => b.type === 'tool_use',
  );

  return {
    data:  toolUse?.input ?? null,
    usage: buildUsage(model, response.usage.input_tokens, response.usage.output_tokens),
  };
}

/** Structured JSON extraction via tool use. */
export async function extract(
  opts: AiExtractOptions,
): Promise<{ data: unknown; usage: AiUsage }> {
  const model = opts.model ?? DEFAULT_MODEL;
  const client = getClient();

  const params: Anthropic.MessageCreateParamsNonStreaming = {
    model,
    max_tokens: opts.maxTokens ?? 1024,
    messages:   opts.messages,
    tools: [
      {
        name:         'extract',
        description:  'Extract structured data matching the provided schema.',
        input_schema: { type: 'object', ...opts.schema } as Anthropic.Tool['input_schema'],
      },
    ],
    tool_choice: { type: 'tool', name: 'extract' },
    ...(opts.system !== undefined ? { system: opts.system } : {}),
  };

  const response = await client.messages.create(params);

  const toolUse = response.content.find(
    (b): b is Anthropic.ToolUseBlock => b.type === 'tool_use',
  );

  return {
    data:  toolUse?.input ?? null,
    usage: buildUsage(model, response.usage.input_tokens, response.usage.output_tokens),
  };
}
