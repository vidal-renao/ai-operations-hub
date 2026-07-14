import { describe, it, expect, vi } from 'vitest';
import { validateUpload, ALLOWED_FILE_TYPES } from './types';
import { chunkText, CHUNK_SIZE } from './chunk';
import { extractContent } from './extract';
import type { ExtractDeps } from './extract';
import { parseDocx, parseXlsx } from './office';
import { objectKey } from './storage';
import { makeDocx, makeXlsx, makePdf } from './test-fixtures';
import { LlmTimeoutError, LlmCircuitOpenError } from '../workflow/llm-guard';
import type { AiUsage } from '@hub/ai';

const usage: AiUsage = {
  model: 'claude-haiku-4-5-20251001',
  promptTokens: 100, completionTokens: 50, totalTokens: 150, estimatedCostUsd: 0.00028,
};

const goodPayload = {
  text: 'Server room UPS maintenance contract. Annual fee 4242 CHF, provider PowerSafe AG.',
  summary: 'UPS maintenance contract with PowerSafe AG.',
  doc_type: 'contract',
  entities: ['PowerSafe AG', '4242 CHF'],
};

const passthroughGuard: ExtractDeps['guard'] = (_label, call) => call();

// ── upload whitelist (ADR-004 §6) ─────────────────────────────────────────────

describe('validateUpload — strict whitelist', () => {
  it('accepts each whitelisted type at its size cap boundary', () => {
    for (const t of ALLOWED_FILE_TYPES) {
      const name = `file.${t.extensions[0]}`;
      expect(validateUpload(name, t.mime, t.maxBytes)).toEqual({ ok: true, type: t });
      expect(validateUpload(name, t.mime, t.maxBytes + 1)).toEqual({ ok: false, reason: 'too-large' });
    }
  });

  it('rejects MIME types not on the whitelist', () => {
    expect(validateUpload('a.exe', 'application/x-msdownload', 10)).toEqual({ ok: false, reason: 'mime-not-allowed' });
    expect(validateUpload('a.gif', 'image/gif', 10)).toEqual({ ok: false, reason: 'mime-not-allowed' });
    expect(validateUpload('a.doc', 'application/msword', 10)).toEqual({ ok: false, reason: 'mime-not-allowed' });
  });

  it('rejects extension/MIME disagreement (spoofed filename)', () => {
    expect(validateUpload('evil.exe', 'application/pdf', 10)).toEqual({ ok: false, reason: 'extension-mismatch' });
    expect(validateUpload('photo.png', 'image/jpeg', 10)).toEqual({ ok: false, reason: 'extension-mismatch' });
  });

  it('rejects empty files', () => {
    expect(validateUpload('a.pdf', 'application/pdf', 0)).toEqual({ ok: false, reason: 'empty' });
  });
});

describe('objectKey — tenant-scoped, sanitized', () => {
  it('prefixes tenant and document ids and strips path separators', () => {
    const key = objectKey('tenant-1', 'doc-1', '../../etc/passwd contract.pdf');
    expect(key).toBe('tenant-1/doc-1/.._.._etc_passwd_contract.pdf');
    expect(key.split('/').slice(0, 2)).toEqual(['tenant-1', 'doc-1']);
  });
});

// ── chunking (ADR-004 §5) ─────────────────────────────────────────────────────

describe('chunkText', () => {
  it('returns a single headed chunk for short text', () => {
    const chunks = chunkText('Short paragraph.', 'a.pdf');
    expect(chunks).toHaveLength(1);
    expect(chunks[0]).toBe('«a.pdf» — part 1/1\nShort paragraph.');
  });

  it('splits long text into overlapping chunks with provenance headers', () => {
    const paragraph = 'Lorem ipsum dolor sit amet consectetur adipiscing elit. '.repeat(12);
    const text = Array.from({ length: 6 }, (_, i) => `Section ${i + 1}. ${paragraph}`).join('\n\n');
    const chunks = chunkText(text, 'big.pdf');

    expect(chunks.length).toBeGreaterThan(1);
    chunks.forEach((c, i) => {
      expect(c.startsWith(`«big.pdf» — part ${i + 1}/${chunks.length}\n`)).toBe(true);
      // header + body must stay in the same order of magnitude as CHUNK_SIZE
      expect(c.length).toBeLessThan(CHUNK_SIZE + 200);
    });
    // Full coverage: every section header must appear in some chunk.
    for (let i = 1; i <= 6; i++) {
      expect(chunks.some((c) => c.includes(`Section ${i}.`))).toBe(true);
    }
  });

  it('returns [] for empty text', () => {
    expect(chunkText('   \n ', 'x.pdf')).toEqual([]);
  });
});

// ── local Office parsing (C.4 — real formats, real parsers) ──────────────────

describe('office parsers', () => {
  it('parseDocx extracts paragraphs from a real docx', async () => {
    const docx = makeDocx(['Quarterly uptime report.', 'Datacenter Basel reached 99.98% uptime.']);
    const { text } = await parseDocx(docx);
    expect(text).toContain('Quarterly uptime report.');
    expect(text).toContain('99.98%');
  });

  it('parseXlsx renders each sheet as named CSV block', () => {
    const xlsx = makeXlsx({
      Costs:  [['item', 'chf'], ['UPS battery', 950], ['Rack rental', 1200]],
      Notes:  [['note'], ['renew PowerSafe contract']],
    });
    const { text, sheets } = parseXlsx(xlsx);
    expect(sheets).toBe(2);
    expect(text).toContain('## Sheet: Costs');
    expect(text).toContain('UPS battery,950');
    expect(text).toContain('renew PowerSafe contract');
  });
});

// ── extraction dispatch + resilience (B.5 fakes) ──────────────────────────────

describe('extractContent', () => {
  it('pdf: sends base64 document media through the guard and parses the payload', async () => {
    const extractDocumentImpl = vi.fn().mockResolvedValue({ data: goodPayload, usage });
    const guardLabels: string[] = [];
    const guard: ExtractDeps['guard'] = (label, call) => { guardLabels.push(label); return call(); };
    const pdf = makePdf('UPS maintenance contract 4242 CHF');

    const { result, usage: u } = await extractContent(
      { kind: 'pdf', mime: 'application/pdf', bytes: pdf, filename: 'contract.pdf', tenantId: 't1', costTag: 'doc:extract:pdf:test' },
      { guard, extractDocumentImpl },
    );

    expect(guardLabels).toEqual(['doc:extract:pdf']);
    const call = extractDocumentImpl.mock.calls[0]![0] as { media: { kind: string; base64: string } };
    expect(call.media.kind).toBe('pdf');
    expect(Buffer.from(call.media.base64, 'base64').subarray(0, 5).toString()).toBe('%PDF-');
    expect(result.docType).toBe('contract');
    expect(result.text).toContain('4242 CHF');
    expect(result.meta.chars).toBe(result.text.length);
    expect(u).toBe(usage);
  });

  it('image: passes the image media type through', async () => {
    const extractDocumentImpl = vi.fn().mockResolvedValue({ data: goodPayload, usage });
    await extractContent(
      { kind: 'image', mime: 'image/png', bytes: new Uint8Array([1, 2]), filename: 'scan.png', tenantId: 't1', costTag: 'doc:extract:image:test' },
      { guard: passthroughGuard, extractDocumentImpl },
    );
    const call = extractDocumentImpl.mock.calls[0]![0] as { media: { kind: string; mediaType: string } };
    expect(call.media).toMatchObject({ kind: 'image', mediaType: 'image/png' });
  });

  it('docx: local parse is authoritative for text; LLM contributes summary/type', async () => {
    const extractImpl = vi.fn().mockResolvedValue({
      data: { ...goodPayload, text: 'LLM SHOULD NOT OVERRIDE THIS' }, usage,
    });
    const docx = makeDocx(['Incident postmortem for switch failure SW-77.']);

    const { result } = await extractContent(
      { kind: 'docx', mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', bytes: docx, filename: 'postmortem.docx', tenantId: 't1', costTag: 'doc:extract:docx:test' },
      { guard: passthroughGuard, extractImpl },
    );

    expect(result.text).toContain('SW-77');
    expect(result.text).not.toContain('LLM SHOULD NOT OVERRIDE THIS');
    expect(result.summary).toBe(goodPayload.summary);
    // Binary must never reach the LLM — the extract() message is plain text.
    const call = extractImpl.mock.calls[0]![0] as { messages: { content: string }[] };
    expect(call.messages[0]!.content).toContain('SW-77');
  });

  it('xlsx: sheet count lands in meta', async () => {
    const extractImpl = vi.fn().mockResolvedValue({ data: goodPayload, usage });
    const xlsx = makeXlsx({ Budget: [['a', 1]], Plan: [['b', 2]] });

    const { result } = await extractContent(
      { kind: 'xlsx', mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', bytes: xlsx, filename: 'budget.xlsx', tenantId: 't1', costTag: 'doc:extract:xlsx:test' },
      { guard: passthroughGuard, extractImpl },
    );
    expect(result.meta.sheets).toBe(2);
  });

  it('propagates guard timeout errors (M5 resilience — caller marks the document failed)', async () => {
    const guard: ExtractDeps['guard'] = () => Promise.reject(new LlmTimeoutError('doc:extract:pdf', 30_000));
    await expect(
      extractContent(
        { kind: 'pdf', mime: 'application/pdf', bytes: makePdf('x'), filename: 'a.pdf', tenantId: 't1', costTag: 'c' },
        { guard, extractDocumentImpl: vi.fn() },
      ),
    ).rejects.toBeInstanceOf(LlmTimeoutError);
  });

  it('propagates open-breaker errors without calling the provider', async () => {
    const extractDocumentImpl = vi.fn();
    const guard: ExtractDeps['guard'] = () => Promise.reject(new LlmCircuitOpenError(Date.now() + 60_000));
    await expect(
      extractContent(
        { kind: 'pdf', mime: 'application/pdf', bytes: makePdf('x'), filename: 'a.pdf', tenantId: 't1', costTag: 'c' },
        { guard, extractDocumentImpl },
      ),
    ).rejects.toBeInstanceOf(LlmCircuitOpenError);
    expect(extractDocumentImpl).not.toHaveBeenCalled();
  });

  it('rejects an extraction with no usable text', async () => {
    const extractDocumentImpl = vi.fn().mockResolvedValue({ data: { ...goodPayload, text: '   ' }, usage });
    await expect(
      extractContent(
        { kind: 'pdf', mime: 'application/pdf', bytes: makePdf('x'), filename: 'a.pdf', tenantId: 't1', costTag: 'c' },
        { guard: passthroughGuard, extractDocumentImpl },
      ),
    ).rejects.toThrow('no usable text');
  });
});

// ── real end-to-end extraction (B.5) — runs only where ANTHROPIC_API_KEY exists ─

describe.runIf(Boolean(process.env['ANTHROPIC_API_KEY']?.trim()))('extractContent E2E (real Claude)', () => {
  it('extracts real text from a generated PDF', async () => {
    const pdf = makePdf('AI Operations Hub fixture: UPS maintenance invoice total 4242 CHF from PowerSafe AG.');
    const { result, usage: u } = await extractContent(
      { kind: 'pdf', mime: 'application/pdf', bytes: pdf, filename: 'fixture.pdf', tenantId: 'e2e', costTag: 'doc:extract:pdf:e2e-test' },
      { guard: passthroughGuard },
    );
    expect(result.text).toContain('4242');
    expect(result.meta.chars).toBeGreaterThan(20);
    expect(u.totalTokens).toBeGreaterThan(0);
  }, 60_000);
});
