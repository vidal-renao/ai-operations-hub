import { describe, it, expect } from 'vitest';
import { validateGraph } from '@hub/workflow';
import { documentRouter, systemWorkflowGraph } from './document.js';
import type { TrpcContext } from '../context.js';

const TEST_TENANT_ID = '00000000-0000-4000-8000-000000000001';

function caller(permissions: string[]): ReturnType<typeof documentRouter.createCaller> {
  const ctx: TrpcContext = {
    tenantSlug: 'novatech-msp',
    tenantId: TEST_TENANT_ID,
    userPermissions: permissions,
    actorId: 'test-user',
    traceId: 'test-trace',
  };
  return documentRouter.createCaller(ctx);
}

describe('document router — permission gates (deny by default)', () => {
  it('rejects list/get without docs.view', async () => {
    const c = caller([]);
    await expect(c.list({ tenantSlug: 'novatech-msp' })).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(c.get({ tenantSlug: 'novatech-msp', id: '00000000-0000-4000-8000-000000000000' }))
      .rejects.toMatchObject({ code: 'FORBIDDEN' });
  });

  it('rejects upload mutations with docs.view only (docs.manage required)', async () => {
    const c = caller(['docs.view']);
    await expect(
      c.createUploadUrl({ tenantSlug: 'novatech-msp', filename: 'a.pdf', mime: 'application/pdf', sizeBytes: 10 }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(
      c.reprocess({ tenantSlug: 'novatech-msp', id: '00000000-0000-4000-8000-000000000000' }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });

  it('rejects a mismatched client tenant selector before any database access', async () => {
    const c = caller(['docs.view']);
    await expect(c.list({ tenantSlug: 'lex-partners-legal' }))
      .rejects.toMatchObject({ code: 'FORBIDDEN' });
  });
});

describe('document router — whitelist boundary (before any DB/Storage access)', () => {
  it('rejects a non-whitelisted mime with BAD_REQUEST (no DB needed)', async () => {
    const c = caller(['docs.manage']);
    await expect(
      c.createUploadUrl({ tenantSlug: 'novatech-msp', filename: 'evil.exe', mime: 'application/x-msdownload', sizeBytes: 10 }),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
  });

  it('rejects a spoofed extension with BAD_REQUEST', async () => {
    const c = caller(['docs.manage']);
    await expect(
      c.confirmUpload({
        tenantSlug: 'novatech-msp', documentId: '00000000-0000-4000-8000-000000000000',
        filename: 'evil.exe', mime: 'application/pdf', sizeBytes: 10,
      }),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
  });

  it('rejects an oversized PDF with BAD_REQUEST', async () => {
    const c = caller(['docs.manage']);
    await expect(
      c.createUploadUrl({ tenantSlug: 'novatech-msp', filename: 'big.pdf', mime: 'application/pdf', sizeBytes: 21 * 1024 * 1024 }),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
  });
});

describe('system document-processing workflow graph', () => {
  it('is a valid, executable workflow graph', () => {
    const validation = validateGraph(systemWorkflowGraph);
    expect(validation.ok).toBe(true);
  });

  it('wires the trigger payload into doc.process', () => {
    const action = systemWorkflowGraph.nodes.find((n) => n.type === 'action');
    expect(action?.config).toMatchObject({
      action: 'doc.process',
      params: { documentId: '{{trigger.documentId}}' },
    });
  });
});
