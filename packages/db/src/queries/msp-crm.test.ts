import { beforeEach, describe, expect, it, vi } from 'vitest';
import { drizzle } from 'drizzle-orm/pg-proxy';
import { recordTableQualified } from '../test-support/sql.js';
import type { HubDb } from '../client.js';
import {
  getMspQuoteForUpdate, listMspContracts, listMspContractOptions, listMspQuotes, listMspQuoteLines,
  replaceMspQuoteLines, updateMspContract,
} from './msp-crm.js';

const tenant = 'b9f19212-6146-46c5-9b3b-925f573667fd';
const id = '745adfe9-f700-4366-8718-fbe72e841b58';
const execute = vi.fn<(query: string, params: unknown[]) => Promise<{ rows: unknown[][] }>>()
  .mockResolvedValue({ rows: [] });
const db = drizzle(recordTableQualified(execute)) as unknown as HubDb;

beforeEach(() => execute.mockClear());

describe('IT/MSP explicit tenant scoping', () => {
  it.each([
    { table: 'msp_contract', list: listMspContracts },
    { table: 'msp_quote', list: listMspQuotes },
  ])('paginates $table under the tenant', async ({ table, list }) => {
    await list(db, tenant, { limit: 21, offset: 20 });
    const [sql, params] = execute.mock.calls[0]!;
    expect(sql).toContain(`from "hub"."${table}"`);
    expect(sql).toContain(`"${table}"."tenant_id" = $1`);
    expect(sql).toContain(`order by "${table}"."created_at" desc, "${table}"."id" desc`);
    expect(params).toEqual([tenant, 21, 20]);
  });

  it('locks a quote only after matching both tenant and id', async () => {
    await getMspQuoteForUpdate(db, tenant, id);
    const [sql, params] = execute.mock.calls[0]!;
    expect(sql).toContain('"msp_quote"."tenant_id" = $1');
    expect(sql).toContain('"msp_quote"."id" = $2');
    expect(sql).toContain('for update');
    expect(params).toEqual([tenant, id, 1]);
  });

  it('returns all tenant-scoped contract selector choices without a silent limit', async () => {
    await listMspContractOptions(db, tenant);
    const [sql, params] = execute.mock.calls[0]!;
    expect(sql).toContain('"msp_contract"."tenant_id" = $1');
    expect(sql).toContain('order by "msp_contract"."title" asc, "msp_contract"."id" asc');
    expect(sql).not.toContain('limit');
    expect(params).toEqual([tenant]);
  });

  it('reads and replaces only lines belonging to the selected tenant and quote', async () => {
    await listMspQuoteLines(db, tenant, id);
    expect(execute.mock.calls[0]![0]).toContain('"msp_quote_line"."tenant_id" = $1');
    expect(execute.mock.calls[0]![1]).toEqual([tenant, id]);
    execute.mockClear();
    await replaceMspQuoteLines(db, tenant, id, []);
    expect(execute.mock.calls[0]![0]).toContain('delete from "hub"."msp_quote_line"');
    expect(execute.mock.calls[0]![1]).toEqual([tenant, id]);
  });

  it('guards updates by tenant and id', async () => {
    await updateMspContract(db, tenant, id, { title: 'Changed' });
    const [sql, params] = execute.mock.calls[0]!;
    expect(sql).toContain('"msp_contract"."tenant_id" = ');
    expect(sql).toContain('"msp_contract"."id" = ');
    expect(params).toContain(tenant);
    expect(params).toContain(id);
  });

  it('rejects invalid pagination before SQL', async () => {
    await expect(listMspContracts(db, tenant, { limit: 101 })).rejects.toBeInstanceOf(RangeError);
    expect(execute).not.toHaveBeenCalled();
  });
});
