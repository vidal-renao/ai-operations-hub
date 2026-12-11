/**
 * Document processing pipeline (M6b, T-0605 — ADR-004 §5).
 *
 * Runs INSIDE the workflow queue (`doc.process` action) so it inherits the M5
 * machinery: retry with backoff, reaper, per-step logs. Flow:
 *
 *   download → extract (path A/B by MIME) → chunk → embed (Voyage) → upsert
 *   chunks + costs + audits + status `indexed` in ONE tenant tx.
 *
 * Failures mark the document `failed` (with reason) and persist any cost already
 * incurred (a billable extraction survives a later indexing failure — same
 * contract as agent grounding, ADR-005), then rethrow so the queue retries.
 * A later successful attempt flips the document back to `indexed`.
 *
 * Node output / logs carry METADATA ONLY (counts, types, sizes) — never content.
 */
import {
  withTenant, getDocument, updateDocumentPipeline,
  upsertEmbedding, deleteEmbeddingsBeyond, writeCostEntry, audit,
} from '@hub/db';
import { embedMany } from '@hub/ai';
import type { AiUsage } from '@hub/ai';
import { downloadObject } from './storage';
import { extractContent } from './extract';
import type { ExtractDeps, ExtractInput } from './extract';
import { chunkText } from './chunk';
import { ALLOWED_FILE_TYPES, validateUpload } from './types';
import type { ExtractionResult } from './types';
import { embedBreaker } from '../workflow/llm-guard';
import { storableErrorMessage } from '../public-error';

const PIPELINE_ACTOR = 'doc-pipeline';

export interface ProcessDeps {
  guard:              ExtractDeps['guard'];
  downloadImpl?:      (key: string) => Promise<Uint8Array>;
  extractContentImpl?: (input: ExtractInput, deps: ExtractDeps) => Promise<{ result: ExtractionResult; usage: AiUsage }>;
  embedManyImpl?:     typeof embedMany;
}

export interface ProcessOutput {
  documentId: string;
  docType:    string;
  chunks:     number;
  chars:      number;
  extractTokens: number;
  embedTokens:   number;
}

interface IncurredCost {
  usage:   AiUsage;
  costTag: string;
}

export async function processDocument(
  tenantId: string,
  documentId: string,
  deps: ProcessDeps,
): Promise<ProcessOutput> {
  const download   = deps.downloadImpl ?? downloadObject;
  const doExtract  = deps.extractContentImpl ?? extractContent;
  const doEmbed    = deps.embedManyImpl ?? embedMany;

  const doc = await withTenant(tenantId, async (db) => {
    const d = await getDocument(db, tenantId, documentId);
    if (!d) throw new Error(`document '${documentId}' not found for tenant`);
    return d;
  });

  const fileType = ALLOWED_FILE_TYPES.find((t) => t.mime === doc.mime.toLowerCase());
  if (!fileType) throw new Error(`document '${documentId}' has non-whitelisted mime '${doc.mime}'`);

  await withTenant(tenantId, (db) =>
    updateDocumentPipeline(db, tenantId, documentId, { status: 'extracting', error: null }),
  );

  const incurred: IncurredCost[] = [];
  const extractCostTag = `doc:extract:${fileType.kind}:workflow`;
  const indexCostTag   = 'doc:index:workflow';

  try {
    // ── extract (AI call outside any tx) ─────────────────────────────────────
    const bytes = await download(doc.storageKey);
    const validation = validateUpload(doc.filename, doc.mime, bytes.byteLength);
    if (!validation.ok) throw new Error(`document upload rejected: ${validation.reason}`);
    const extractDeps: ExtractDeps = { guard: deps.guard };
    const { result, usage: extractUsage } = await doExtract(
      {
        kind: fileType.kind, mime: fileType.mime, bytes,
        filename: doc.filename, tenantId, costTag: extractCostTag,
      },
      extractDeps,
    );
    incurred.push({ usage: extractUsage, costTag: extractCostTag });

    // ── chunk + embed (Voyage breaker — separate failure domain) ─────────────
    const chunks = chunkText(result.text, doc.filename);
    if (chunks.length === 0) throw new Error('extraction produced no indexable chunks');

    const { vectors, usage: embedUsage } = await embedBreaker.exec(() =>
      doEmbed({
        tenantId, agentId: PIPELINE_ACTOR, costTag: indexCostTag,
        inputs: chunks, inputType: 'document',
      }),
    );
    incurred.push({ usage: embedUsage, costTag: indexCostTag });

    // ── persist everything in ONE tenant tx ──────────────────────────────────
    await withTenant(tenantId, async (db) => {
      for (let i = 0; i < chunks.length; i++) {
        await upsertEmbedding(db, {
          tenantId,
          sourceType: 'document',
          sourceId:   documentId,
          chunkIndex: i,
          content:    chunks[i]!,
          embedding:  vectors[i]!,
        });
      }
      await deleteEmbeddingsBeyond(db, tenantId, 'document', documentId, chunks.length);

      for (const c of incurred) {
        await writeCostEntry(db, {
          tenantId, agentId: PIPELINE_ACTOR, model: c.usage.model,
          promptTokens: c.usage.promptTokens, completionTokens: c.usage.completionTokens,
          totalTokens: c.usage.totalTokens, estimatedCostUsd: c.usage.estimatedCostUsd,
          costTag: c.costTag,
        });
      }

      await audit(db, {
        tenantId, actorId: PIPELINE_ACTOR,
        action: 'document.extract', entityType: 'document', entityId: documentId,
        payload: { kind: fileType.kind, docType: result.docType, chars: result.meta.chars, ...(result.meta.pages !== undefined ? { pages: result.meta.pages } : {}), ...(result.meta.sheets !== undefined ? { sheets: result.meta.sheets } : {}) },
      });
      await audit(db, {
        tenantId, actorId: PIPELINE_ACTOR,
        action: 'document.index', entityType: 'document', entityId: documentId,
        payload: { chunks: chunks.length, model: embedUsage.model, tokens: embedUsage.totalTokens },
      });

      await updateDocumentPipeline(db, tenantId, documentId, {
        status:  'indexed',
        docType: result.docType,
        error:   null,
        extracted: {
          summary:  result.summary,
          entities: result.entities,
          chars:    result.meta.chars,
          chunks:   chunks.length,
          ...(result.meta.pages !== undefined ? { pages: result.meta.pages } : {}),
          ...(result.meta.sheets !== undefined ? { sheets: result.meta.sheets } : {}),
        },
      });
    });

    return {
      documentId,
      docType: result.docType,
      chunks:  chunks.length,
      chars:   result.meta.chars,
      extractTokens: extractUsage.totalTokens,
      embedTokens:   embedUsage.totalTokens,
    };
  } catch (err) {
    const reason = storableErrorMessage(err, 'processing failed');
    // Mark failed + persist any billable usage already incurred, then rethrow
    // (the queue's retry/backoff owns what happens next).
    await withTenant(tenantId, async (db) => {
      for (const c of incurred) {
        await writeCostEntry(db, {
          tenantId, agentId: PIPELINE_ACTOR, model: c.usage.model,
          promptTokens: c.usage.promptTokens, completionTokens: c.usage.completionTokens,
          totalTokens: c.usage.totalTokens, estimatedCostUsd: c.usage.estimatedCostUsd,
          costTag: c.costTag,
        });
      }
      await updateDocumentPipeline(db, tenantId, documentId, {
        status: 'failed',
        error:  reason.slice(0, 500),
      });
    });
    throw err;
  }
}
