import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AiUsage } from '@hub/ai';
import { processDocument } from './process';
import { ALLOWED_FILE_TYPES } from './types';
import type { ExtractDeps, ExtractInput } from './extract';
import type { ExtractionResult } from './types';

const mocks = vi.hoisted(() => ({
  withTenant: vi.fn(), getDocument: vi.fn(), updateDocumentPipeline: vi.fn(),
  upsertEmbedding: vi.fn(), deleteEmbeddingsBeyond: vi.fn(), writeCostEntry: vi.fn(), audit: vi.fn(),
}));

vi.mock('@hub/db', () => mocks);
vi.mock('@hub/ai', () => ({ embedMany: () => { throw new Error('Use the injected embedding client'); } }));
vi.mock('./extract', () => ({ extractContent: () => { throw new Error('Use the injected extractor'); } }));
vi.mock('./storage', () => ({ downloadObject: () => { throw new Error('Use the injected download'); } }));
vi.mock('../workflow/llm-guard', () => ({
  embedBreaker: { exec: <T>(operation: () => Promise<T>) => operation() },
}));

const TENANT = 'tenant-pipeline-test';
const DOCUMENT = 'document-pipeline-test';
const transaction = { name: 'pipeline-test-transaction' };
const document = {
  id: DOCUMENT, tenantId: TENANT, filename: 'example.pdf', mime: 'application/pdf',
  sizeBytes: 1, storageKey: `${TENANT}/${DOCUMENT}/example.pdf`,
};
const usage: AiUsage = {
  model: 'test-extractor', promptTokens: 10, completionTokens: 5,
  totalTokens: 15, estimatedCostUsd: 0.00001,
};
const result: ExtractionResult = {
  text: 'An example document.', summary: 'Example summary', docType: 'report', entities: [], meta: { chars: 20 },
};
const download = vi.fn<() => Promise<Uint8Array>>();
const extract = vi.fn<(input: ExtractInput, deps: ExtractDeps) => Promise<{ result: ExtractionResult; usage: AiUsage }>>();
const embed = vi.fn<NonNullable<Parameters<typeof processDocument>[2]['embedManyImpl']>>();
const guard: ExtractDeps['guard'] = (_label, operation) => operation();
const deps = { guard, downloadImpl: download, extractContentImpl: extract, embedManyImpl: embed };

beforeEach(() => {
  vi.clearAllMocks();
  mocks.withTenant.mockImplementation(async (_tenant: string, operation: (db: typeof transaction) => unknown) => operation(transaction));
  mocks.getDocument.mockResolvedValue(document);
  download.mockReset().mockResolvedValue(new Uint8Array([1, 2]));
  extract.mockReset().mockResolvedValue({ result, usage });
  embed.mockReset().mockResolvedValue({ vectors: [[0, 1]], usage: { ...usage, model: 'test-embedder' } });
});

function expectRejectedBeforeExtraction(reason: string): void {
  expect(extract).not.toHaveBeenCalled();
  expect(embed).not.toHaveBeenCalled();
  expect(mocks.upsertEmbedding).not.toHaveBeenCalled();
  expect(mocks.deleteEmbeddingsBeyond).not.toHaveBeenCalled();
  expect(mocks.writeCostEntry).not.toHaveBeenCalled();
  expect(mocks.audit).not.toHaveBeenCalled();
  expect(mocks.updateDocumentPipeline).toHaveBeenLastCalledWith(transaction, TENANT, DOCUMENT, {
    status: 'failed', error: expect.stringContaining(reason),
  });
}

describe('document processing validates the downloaded bytes before extraction', () => {
  it.each(ALLOWED_FILE_TYPES)('rejects actual bytes above the existing cap for $mime despite small client metadata', async (type) => {
    mocks.getDocument.mockResolvedValue({ ...document, filename: `example.${type.extensions[0]}`, mime: type.mime });
    download.mockResolvedValue(new Uint8Array(type.maxBytes + 1));
    await expect(processDocument(TENANT, DOCUMENT, deps)).rejects.toThrow('too-large');
    expectRejectedBeforeExtraction('too-large');
  });

  it('rejects an empty downloaded file even when its metadata claims a positive size', async () => {
    download.mockResolvedValue(new Uint8Array(0));
    await expect(processDocument(TENANT, DOCUMENT, deps)).rejects.toThrow('empty');
    expectRejectedBeforeExtraction('empty');
  });

  it('rejects filename and MIME disagreement before invoking a parser or AI', async () => {
    mocks.getDocument.mockResolvedValue({ ...document, filename: 'example.exe' });
    await expect(processDocument(TENANT, DOCUMENT, deps)).rejects.toThrow('extension-mismatch');
    expectRejectedBeforeExtraction('extension-mismatch');
  });

  it('extracts and indexes a valid download, retaining the success audits and costs', async () => {
    const bytes = new Uint8Array([1, 2]);
    download.mockResolvedValue(bytes);
    await expect(processDocument(TENANT, DOCUMENT, deps)).resolves.toMatchObject({ documentId: DOCUMENT, chunks: 1 });
    expect(extract).toHaveBeenCalledWith(expect.objectContaining({ bytes, kind: 'pdf', mime: 'application/pdf' }), { guard });
    expect(download.mock.invocationCallOrder[0]).toBeLessThan(extract.mock.invocationCallOrder[0]!);
    expect(extract.mock.invocationCallOrder[0]).toBeLessThan(embed.mock.invocationCallOrder[0]!);
    expect(mocks.audit).toHaveBeenCalledTimes(2);
    expect(mocks.writeCostEntry).toHaveBeenCalledTimes(2);
    expect(mocks.updateDocumentPipeline).toHaveBeenLastCalledWith(transaction, TENANT, DOCUMENT, expect.objectContaining({ status: 'indexed' }));
  });

  it('honors case-insensitive upload MIME and filename validation and passes canonical MIME to extraction', async () => {
    mocks.getDocument.mockResolvedValue({ ...document, filename: 'EXAMPLE.PDF', mime: 'APPLICATION/PDF' });
    await expect(processDocument(TENANT, DOCUMENT, deps)).resolves.toMatchObject({ documentId: DOCUMENT });
    expect(extract).toHaveBeenCalledWith(expect.objectContaining({ mime: 'application/pdf', kind: 'pdf' }), { guard });
  });

  it('preserves incurred extraction cost if indexing fails after valid download', async () => {
    embed.mockRejectedValue(new Error('indexing unavailable'));
    await expect(processDocument(TENANT, DOCUMENT, deps)).rejects.toThrow('indexing unavailable');
    expect(mocks.writeCostEntry).toHaveBeenCalledOnce();
    expect(mocks.writeCostEntry).toHaveBeenCalledWith(transaction, expect.objectContaining({
      tenantId: TENANT, costTag: 'doc:extract:pdf:workflow', totalTokens: usage.totalTokens,
    }));
    expect(mocks.updateDocumentPipeline).toHaveBeenLastCalledWith(transaction, TENANT, DOCUMENT, {
      status: 'failed', error: 'indexing unavailable',
    });
  });

  it('never stores the SQL or parameters of a failed database query', async () => {
    const failure = new Error('Failed query: insert into "hub"."ai_embedding" values ($1)\nparams: confidential chunk');
    mocks.upsertEmbedding.mockRejectedValueOnce(failure);
    await expect(processDocument(TENANT, DOCUMENT, deps)).rejects.toBe(failure);
    expect(mocks.updateDocumentPipeline).toHaveBeenLastCalledWith(transaction, TENANT, DOCUMENT, {
      status: 'failed', error: 'processing failed',
    });
  });
});
