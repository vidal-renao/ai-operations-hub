import { beforeEach, describe, expect, it, vi } from 'vitest';
import { drizzle } from 'drizzle-orm/pg-proxy';
import { recordTableQualified } from '../test-support/sql.js';
import type { HubDb } from '../client.js';
import {
  getMspTicketForUpdate, listMspAssets, listMspMaintenance, setMspTicketContract,
  updateMspAsset,
} from './msp-service.js';

const tenant = 'b9f19212-6146-46c5-9b3b-925f573667fd';
const id = '745adfe9-f700-4366-8718-fbe72e841b58';
const execute = vi.fn<(query: string, params: unknown[]) => Promise<{ rows: unknown[][] }>>()
  .mockResolvedValue({ rows: [] });
const db = drizzle(recordTableQualified(execute)) as unknown as HubDb;

beforeEach(() => execute.mockClear());

describe('MSP service query tenant scope', () => {
  it('filters asset list by tenant and customer with stable pagination', async () => {
    await listMspAssets(db, tenant, id, 21, 20);
    const [sql, params] = execute.mock.calls[0]!;
    expect(sql).toContain('"itsm_asset"."tenant_id" = $1');
    expect(sql).toContain('"itsm_asset"."account_id" = $2');
    expect(sql).toContain('order by "itsm_asset"."name" asc, "itsm_asset"."id" asc');
    expect(params).toEqual([tenant, id, 21, 20]);
  });

  it('filters scheduled work by tenant and asset', async () => {
    await listMspMaintenance(db, tenant, id, 10, 20);
    const [sql, params] = execute.mock.calls[0]!;
    expect(sql).toContain('"msp_maintenance"."tenant_id" = $1');
    expect(sql).toContain('"msp_maintenance"."asset_id" = $2');
    expect(params).toEqual([tenant, id, 10, 20]);
  });

  it('locks only matching ticket before contract association', async () => {
    await getMspTicketForUpdate(db, tenant, id);
    const [sql, params] = execute.mock.calls[0]!;
    expect(sql).toContain('"itsm_ticket"."tenant_id" = $1');
    expect(sql).toContain('"itsm_ticket"."id" = $2');
    expect(sql).toContain('for update');
    expect(params).toEqual([tenant, id, 1]);
  });

  it('updates ticket and asset under explicit tenant predicate', async () => {
    await setMspTicketContract(db, tenant, id, null);
    expect(execute.mock.calls[0]![0]).toContain('"itsm_ticket"."tenant_id" = ');
    expect(execute.mock.calls[0]![1]).toContain(tenant);
    execute.mockClear();
    await updateMspAsset(db, tenant, id, { accountId: id });
    expect(execute.mock.calls[0]![0]).toContain('"itsm_asset"."tenant_id" = ');
    expect(execute.mock.calls[0]![1]).toContain(tenant);
  });

  it('rejects invalid list pagination before SQL', async () => {
    await expect(listMspAssets(db, tenant, undefined, 101)).rejects.toBeInstanceOf(RangeError);
    expect(execute).not.toHaveBeenCalled();
  });
});
