import { beforeEach, describe, expect, it, vi } from 'vitest';
import { drizzle } from 'drizzle-orm/pg-proxy';
import { recordTableQualified } from '../test-support/sql.js';
import { getTableConfig } from 'drizzle-orm/pg-core';
import type { HubDb } from '../client.js';
import { crmDocumentLink } from '../schema/crm-document.js';
import { document } from '../schema/document.js';
import {
  createCrmDocumentLink, deleteCrmDocumentLink, getCrmLinkableDocument,
  listCrmDocumentLinks, listCrmLinkableDocuments,
} from './crm-document.js';

const TENANT = 'b9f19212-6146-46c5-9b3b-925f573667fd';
const ID = '745adfe9-f700-4366-8718-fbe72e841b58';
const DOCUMENT = 'dfdf7d65-a0b7-46a0-b21a-643097f29c7e';
let rows: unknown[][] = [];
const execute = vi.fn<(query: string, params: unknown[]) => Promise<{ rows: unknown[][] }>>()
  .mockImplementation(async () => ({ rows }));
const db = drizzle(recordTableQualified(execute)) as unknown as HubDb;

beforeEach(() => {
  rows = [];
  execute.mockClear();
});

describe('CRM document links', () => {
  it('requires compound tenant FKs for documents and all four CRM record types', () => {
    const config = getTableConfig(crmDocumentLink);
    expect(config.foreignKeys).toHaveLength(6);
    const pairs = config.foreignKeys.map((key) => key.reference().columns.map((col) => col.name));
    expect(pairs).toEqual(expect.arrayContaining([
      ['document_id', 'tenant_id'], ['account_id', 'tenant_id'], ['contact_id', 'tenant_id'],
      ['deal_id', 'tenant_id'], ['task_id', 'tenant_id'],
    ]));
    expect(getTableConfig(document).uniqueConstraints.some((item) => item.name === 'document_id_tenant_unique')).toBe(true);
    expect(config.checks.some((item) => item.name === 'crm_document_link_one_target_check')).toBe(true);
  });

  it.each([['deal', 'deal_id'], ['task', 'task_id']] as const)('filters %s links by tenant and record', async (kind, column) => {
    await listCrmDocumentLinks(db, TENANT, kind, ID, 21, 20);
    const [query, params] = execute.mock.calls[0]!;
    expect(query).toContain(`"crm_document_link"."${column}" = $2`);
    expect(params).toEqual([TENANT, ID, 21, 20]);
  });

  it('lists only links for tenant and target with stable pagination', async () => {
    await listCrmDocumentLinks(db, TENANT, 'account', ID, 21, 20);
    const [query, params] = execute.mock.calls[0]!;
    expect(query).toContain('"crm_document_link"."tenant_id" = $1');
    expect(query).toContain('"crm_document_link"."account_id" = $2');
    expect(query).toContain('"crm_document_link"."tenant_id" = "document"."tenant_id"');
    expect(query).toContain('order by "crm_document_link"."created_at" desc, "crm_document_link"."id" desc');
    expect(params).toEqual([TENANT, ID, 21, 20]);
  });

  it('searches a bounded tenant document picker with literal wildcards', async () => {
    await listCrmLinkableDocuments(db, TENANT, 'Q%_\\', 21, 20);
    const [query, params] = execute.mock.calls[0]!;
    expect(query).toContain('"document"."tenant_id" = $1');
    expect(query).toContain('"document"."filename" ilike $2');
    expect(query).toContain('order by "document"."created_at" desc, "document"."id" desc');
    expect(params).toEqual([TENANT, '%Q\\%\\_\\\\%', 21, 20]);
  });

  it('checks a document ID within the tenant before attaching', async () => {
    await getCrmLinkableDocument(db, TENANT, DOCUMENT);
    const [query, params] = execute.mock.calls[0]!;
    expect(query).toContain('"document"."tenant_id" = $1');
    expect(query).toContain('"document"."id" = $2');
    expect(params).toEqual([TENANT, DOCUMENT, 1]);
  });

  it('looks up an existing same-tenant link after insert conflict and scopes deletion', async () => {
    execute.mockResolvedValueOnce({ rows: [] }).mockResolvedValueOnce({
      rows: [[ID, TENANT, DOCUMENT, ID, null, null, null, 'actor', '2026-01-01T00:00:00Z']],
    });
    await createCrmDocumentLink(db, {
      tenantId: TENANT, documentId: DOCUMENT, accountId: ID, contactId: null, createdBy: 'actor',
    });
    expect(execute.mock.calls[0]![0]).toContain('on conflict do nothing');
    expect(execute.mock.calls[1]![0]).toContain('"crm_document_link"."tenant_id" = $1');
    expect(execute.mock.calls[1]![1]).toEqual([TENANT, DOCUMENT, ID, 1]);
    execute.mockClear();
    await deleteCrmDocumentLink(db, TENANT, ID);
    const [query, params] = execute.mock.calls[0]!;
    expect(query).toContain('"crm_document_link"."tenant_id" = $1');
    expect(query).toContain('"crm_document_link"."id" = $2');
    expect(params).toEqual([TENANT, ID]);
  });

  it.each([0, 101, 1.5])('rejects invalid picker limit %s before SQL', async (limit) => {
    await expect(listCrmLinkableDocuments(db, TENANT, '', limit)).rejects.toBeInstanceOf(RangeError);
    expect(execute).not.toHaveBeenCalled();
  });
});
