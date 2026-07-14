/**
 * Document extraction (M6b, T-0605 — ADR-004 §2/§3).
 *
 * PDF/images go to Claude natively (inline base64 via `extractDocument`); Office files
 * are parsed locally first (never sent as binaries) and their TEXT is classified through
 * the same structured call. Both paths return the same `ExtractionResult`.
 *
 * Every LLM call is wrapped in the M5 resilience pattern (llmBreaker + withTimeout) —
 * injected by the caller so this module stays pure enough to unit-test with fakes.
 */
import { z } from 'zod';
import { extractDocument, extract } from '@hub/ai';
import type { AiUsage, AiExtractDocumentOptions, AiExtractOptions } from '@hub/ai';
import type { DocumentKind, ExtractionResult } from './types';
import { parseDocx, parseXlsx } from './office';

/** Advisory classification labels (ITSM-oriented — extraction is advisory, not authoritative). */
const DOC_TYPES = [
  'invoice', 'contract', 'report', 'letter', 'form', 'manual',
  'ticket', 'id_document', 'spreadsheet', 'presentation', 'other',
] as const;

const EXTRACTION_SCHEMA: Record<string, unknown> = {
  properties: {
    text:     { type: 'string', description: 'The full text content, transcribed faithfully. Preserve reading order; use plain text.' },
    summary:  { type: 'string', description: 'Concise summary (max 3 sentences) of what this document is and says.' },
    doc_type: { type: 'string', enum: [...DOC_TYPES], description: 'Best-fit document category.' },
    entities: { type: 'array', items: { type: 'string' }, description: 'Key entities: people, companies, dates, amounts, ticket/invoice numbers.' },
  },
  required: ['text', 'summary', 'doc_type', 'entities'],
};

const ExtractionPayload = z.object({
  text:     z.string(),
  summary:  z.string(),
  doc_type: z.string(),
  entities: z.array(z.string()).max(64).catch([]),
});

const EXTRACT_PROMPT =
  'Extract the full text content of this document, summarize it, classify its type and list key entities. ' +
  'Transcribe faithfully — do not invent content that is not visible.';

/** Injected by the caller: wraps an AI call in the M5 breaker + timeout. */
export type LlmGuard = <T>(label: string, call: () => Promise<T>) => Promise<T>;

export interface ExtractDeps {
  guard: LlmGuard;
  /** @hub/ai seams — injectable for tests. */
  extractDocumentImpl?: (opts: AiExtractDocumentOptions) => Promise<{ data: unknown; usage: AiUsage }>;
  extractImpl?:         (opts: AiExtractOptions) => Promise<{ data: unknown; usage: AiUsage }>;
}

export interface ExtractInput {
  kind:     DocumentKind;
  mime:     string;
  bytes:    Uint8Array;
  filename: string;
  tenantId: string;
  costTag:  string;
}

function parsePayload(data: unknown, fallbackDocType: string): Omit<ExtractionResult, 'meta'> {
  const parsed = ExtractionPayload.safeParse(data);
  if (!parsed.success || parsed.data.text.trim().length === 0) {
    throw new Error('extraction returned no usable text');
  }
  return {
    text:     parsed.data.text,
    summary:  parsed.data.summary,
    docType:  DOC_TYPES.includes(parsed.data.doc_type as (typeof DOC_TYPES)[number])
      ? parsed.data.doc_type
      : fallbackDocType,
    entities: parsed.data.entities,
  };
}

function toBase64(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString('base64');
}

/**
 * Extracts structured content from a document. Returns the result + billable usage
 * (one ledger entry per document, written by the caller in the same tx as the status).
 */
export async function extractContent(
  input: ExtractInput,
  deps: ExtractDeps,
): Promise<{ result: ExtractionResult; usage: AiUsage }> {
  const doExtractDocument = deps.extractDocumentImpl ?? extractDocument;
  const doExtract         = deps.extractImpl ?? extract;

  // ── Path A: PDF / image — Claude native vision (ADR-004 §2) ────────────────
  if (input.kind === 'pdf' || input.kind === 'image') {
    const { data, usage } = await deps.guard(`doc:extract:${input.kind}`, () =>
      doExtractDocument({
        tenantId: input.tenantId,
        agentId:  'doc-pipeline',
        costTag:  input.costTag,
        media: {
          kind:      input.kind === 'pdf' ? 'pdf' : 'image',
          mediaType: input.mime,
          base64:    toBase64(input.bytes),
        },
        prompt:    EXTRACT_PROMPT,
        schema:    EXTRACTION_SCHEMA,
        maxTokens: 4096,
      }),
    );
    const payload = parsePayload(data, 'other');
    return {
      result: { ...payload, meta: { chars: payload.text.length } },
      usage,
    };
  }

  // ── Path B: Office — local pure-JS parse, then text-only classification (§3) ─
  const parsed = input.kind === 'docx' ? await parseDocx(input.bytes) : parseXlsx(input.bytes);
  if (parsed.text.trim().length === 0) {
    throw new Error(`local ${input.kind} parse produced no text`);
  }

  // Classification/summary runs on the TEXT (capped) — never the binary.
  const classificationInput = parsed.text.slice(0, 24_000);
  const { data, usage } = await deps.guard(`doc:extract:${input.kind}`, () =>
    doExtract({
      tenantId: input.tenantId,
      agentId:  'doc-pipeline',
      costTag:  input.costTag,
      messages: [{ role: 'user', content: `${EXTRACT_PROMPT}\n\nDocument "${input.filename}" content:\n${classificationInput}` }],
      schema:   EXTRACTION_SCHEMA,
      maxTokens: 2048,
    }),
  );

  // The locally parsed text is authoritative; the LLM contributes summary/type/entities.
  const payload = parsePayload(data, input.kind === 'xlsx' ? 'spreadsheet' : 'other');
  return {
    result: {
      text:     parsed.text,
      summary:  payload.summary,
      docType:  payload.docType,
      entities: payload.entities,
      meta: {
        chars: parsed.text.length,
        ...(parsed.sheets !== undefined ? { sheets: parsed.sheets } : {}),
      },
    },
    usage,
  };
}
