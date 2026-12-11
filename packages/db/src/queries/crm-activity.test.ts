import { beforeEach, describe, expect, it, vi } from 'vitest';
import { drizzle } from 'drizzle-orm/pg-proxy';
import { recordTableQualified } from '../test-support/sql.js';
import type { HubDb } from '../client.js';
import { listCrmActivity } from './crm-activity.js';

const tenantId = 'b9f19212-6146-46c5-9b3b-925f573667fd';
const recordId = '745adfe9-f700-4366-8718-fbe72e841b58';
const execute = vi.fn<(query: string, params: unknown[]) => Promise<{ rows: unknown[][] }>>()
  .mockResolvedValue({ rows: [] });
const db = drizzle(recordTableQualified(execute)) as unknown as HubDb;

beforeEach(() => execute.mockClear());

describe('CRM activity query', () => {
  it('filters tenant, entity type and ID with stable pagination and no payload', async () => {
    await listCrmActivity(db, tenantId, 'crm_account', recordId, 21, 20);
    const [query, params] = execute.mock.calls[0]!;
    expect(query).toContain('"audit_log"."tenant_id" = $1');
    expect(query).toContain('"audit_log"."entity_type" = $2');
    expect(query).toContain('"audit_log"."entity_id" = $3');
    expect(query).toContain('order by "audit_log"."created_at" desc, "audit_log"."id" desc');
    expect(query).not.toContain('"audit_log"."payload"');
    expect(params).toEqual([tenantId, 'crm_account', recordId, 21, 20]);
  });

  it.each([0, 101, 1.5, Number.NaN])('rejects invalid limit %s before SQL', async (limit) => {
    await expect(listCrmActivity(db, tenantId, 'crm_contact', recordId, limit)).rejects.toBeInstanceOf(RangeError);
    expect(execute).not.toHaveBeenCalled();
  });
});
