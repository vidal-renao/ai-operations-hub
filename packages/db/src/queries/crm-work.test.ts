import { beforeEach, describe, expect, it, vi } from 'vitest';
import { drizzle } from 'drizzle-orm/pg-proxy';
import { getTableConfig } from 'drizzle-orm/pg-core';
import type { HubDb } from '../client.js';
import { crmDeal, crmTask } from '../schema/crm.js';
import {
  listCrmDeals, getCrmDeal, createCrmDeal, updateCrmDeal,
  listCrmTasks, getCrmTask, createCrmTask, updateCrmTask,
  listCrmContactOptions, listCrmDealOptions,
} from './crm.js';

const TENANT = '7a05a21c-19b2-4c38-b65d-df99a10db259';
const ID = '731f4769-dc32-44af-bb25-e26f049a2883';
const LINK = '485870a0-47db-465f-a189-e2c44c3cae6f';
const DATE = '2026-11-29T12:00:00Z';
let rows: unknown[][] = [];
const execute = vi.fn<(query: string, params: unknown[]) => Promise<{ rows: unknown[][] }>>()
  .mockImplementation(async () => ({ rows }));
const db = drizzle(execute) as unknown as HubDb;

function record(entity: string): unknown[] {
  return entity === 'deal'
    ? [ID, TENANT, 'Initial opportunity', null, null, null, DATE, DATE]
    : [ID, TENANT, 'Call customer', null, null, false, null, DATE, DATE];
}

beforeEach(() => {
  rows = [];
  execute.mockClear();
});

describe.each([
  { entity: 'deal', table: 'crm_deal', list: listCrmDeals, get: getCrmDeal, create: createCrmDeal, update: updateCrmDeal },
  { entity: 'task', table: 'crm_task', list: listCrmTasks, get: getCrmTask, create: createCrmTask, update: updateCrmTask },
])('CRM $entity records', ({ entity, table, list, get, create, update }) => {
  it('lists with explicit tenant and stable page ordering', async () => {
    rows = [record(entity)];
    await expect(list(db, TENANT, { limit: 20, offset: 40 })).resolves.toHaveLength(1);
    const [query, params] = execute.mock.calls[0]!;
    expect(query).toContain(`"${table}"."tenant_id" = $1`);
    expect(query).toContain(`order by "${table}"."created_at" desc, "${table}"."id" desc`);
    expect(params).toEqual([TENANT, 20, 40]);
  });

  it('searches title and notes with prepared, escaped text', async () => {
    await list(db, TENANT, { query: '50%_customers' });
    const [query, params] = execute.mock.calls[0]!;
    expect(query).toContain(`"${table}"."title" ilike $2`);
    expect(query).toContain(`"${table}"."notes" ilike $3`);
    expect(params).toEqual([TENANT, '%50\\%\\_customers%', '%50\\%\\_customers%', 50]);
  });

  it('rejects an invalid pagination boundary before SQL', async () => {
    await expect(list(db, TENANT, { limit: 0 })).rejects.toBeInstanceOf(RangeError);
    expect(execute).not.toHaveBeenCalled();
  });

  it('gets only the requested tenant record', async () => {
    rows = [record(entity)];
    await expect(get(db, TENANT, ID)).resolves.toMatchObject({ id: ID, tenantId: TENANT });
    expect(execute.mock.calls[0]![1]).toEqual([TENANT, ID, 1]);
  });

  it('returns null for a missing tenant record', async () => {
    await expect(get(db, TENANT, ID)).resolves.toBeNull();
  });

  it('creates a minimal record with nullable details', async () => {
    rows = [record(entity)];
    await expect(create(db, { tenantId: TENANT, title: 'New record' })).resolves.toMatchObject({ id: ID, notes: null });
    const [query, params] = execute.mock.calls[0]!;
    expect(query).toContain(`insert into "hub"."${table}"`);
    expect(params).toContain(TENANT);
    expect(params).toContain('New record');
    expect(query).not.toContain('"stage"');
  });

  it('fails an insert with no returned row', async () => {
    await expect(create(db, { tenantId: TENANT, title: 'New record' })).rejects.toThrow('insert returned no row');
  });

  it('updates scoped records and preserves an explicitly cleared note', async () => {
    rows = [record(entity)];
    await expect(update(db, TENANT, ID, { notes: null })).resolves.toMatchObject({ id: ID });
    const [query, params] = execute.mock.calls[0]!;
    expect(query).toMatch(/where \("\w+"\."tenant_id" = \$\d+ and "\w+"\."id" = \$\d+\)/);
    expect(query).toContain('"updated_at" =');
    expect(params).toContain(null);
    expect(params).toContain(TENANT);
    expect(params).toContain(ID);
  });

  it('returns null when an update cannot see the tenant record', async () => {
    await expect(update(db, TENANT, ID, { title: 'Changed' })).resolves.toBeNull();
  });

  it('ignores immutable fields injected by a runtime caller', async () => {
    await update(db, TENANT, ID, { title: 'Changed', tenantId: 'other-tenant', stage: 'arbitrary' } as { title: string });
    const [query, params] = execute.mock.calls[0]!;
    expect(params).not.toContain('other-tenant');
    expect(params).not.toContain('arbitrary');
    expect(query.split(' where ')[0]).not.toContain('"tenant_id" =');
  });
});

describe('CRM task dates and completion', () => {
  it('filters completion and due date without removing tenant scope', async () => {
    const due = new Date(DATE);
    await listCrmTasks(db, TENANT, { completed: false, dueBefore: due });
    const [query, params] = execute.mock.calls[0]!;
    expect(query).toContain('"crm_task"."tenant_id" = $1');
    expect(query).toContain('"crm_task"."completed" = $2');
    expect(query).toContain('"crm_task"."due_at" <= $3');
    expect(params).toEqual([TENANT, false, due.toISOString(), 50]);
  });

  it('rejects an invalid date filter before SQL', async () => {
    await expect(listCrmTasks(db, TENANT, { dueBefore: new Date('invalid') })).rejects.toBeInstanceOf(RangeError);
    expect(execute).not.toHaveBeenCalled();
  });

  it('creates a due date and a same-tenant opportunity association', async () => {
    rows = [[ID, TENANT, 'Follow up', null, DATE, false, LINK, DATE, DATE]];
    await expect(createCrmTask(db, { tenantId: TENANT, title: 'Follow up', dueAt: new Date(DATE), dealId: LINK }))
      .resolves.toMatchObject({ dueAt: new Date(DATE), dealId: LINK, completed: false });
    expect(execute.mock.calls[0]![1]).toContain(LINK);
  });

  it('can clear the due date and opportunity and mark completion', async () => {
    rows = [[ID, TENANT, 'Done', null, null, true, null, DATE, DATE]];
    await updateCrmTask(db, TENANT, ID, { dueAt: null, dealId: null, completed: true });
    const [query, params] = execute.mock.calls[0]!;
    expect(query).toContain('"due_at" =');
    expect(query).toContain('"completed" =');
    expect(query).toContain('"deal_id" =');
    expect(params).toContain(true);
    expect(params.filter((param) => param === null)).toHaveLength(2);
  });
});

describe('CRM association contracts', () => {
  it('defines tenant-bound account/contact opportunity and task opportunity foreign keys', () => {
    const dealKeys = getTableConfig(crmDeal).foreignKeys;
    const account = dealKeys.find((key) => key.getName() === 'crm_deal_account_tenant_fk')!.reference();
    const contact = dealKeys.find((key) => key.getName() === 'crm_deal_contact_tenant_fk')!.reference();
    const task = getTableConfig(crmTask).foreignKeys.find((key) => key.getName() === 'crm_task_deal_tenant_fk')!.reference();
    expect(account.columns.map((column) => column.name)).toEqual(['account_id', 'tenant_id']);
    expect(contact.columns.map((column) => column.name)).toEqual(['contact_id', 'tenant_id']);
    expect(task.columns.map((column) => column.name)).toEqual(['deal_id', 'tenant_id']);
    expect(task.foreignColumns.map((column) => column.name)).toEqual(['id', 'tenant_id']);
  });

  it('returns complete contact choices with only id and name', async () => {
    rows = [[ID, 'Customer']];
    await expect(listCrmContactOptions(db, TENANT)).resolves.toEqual([{ id: ID, name: 'Customer' }]);
    const [query, params] = execute.mock.calls[0]!;
    expect(query).toContain('select "id", "name" from "hub"."crm_contact"');
    expect(query).not.toContain('limit');
    expect(params).toEqual([TENANT]);
  });

  it('returns complete opportunity choices with only id and title', async () => {
    rows = [[ID, 'Opportunity']];
    await expect(listCrmDealOptions(db, TENANT)).resolves.toEqual([{ id: ID, title: 'Opportunity' }]);
    const [query, params] = execute.mock.calls[0]!;
    expect(query).toContain('select "id", "title" from "hub"."crm_deal"');
    expect(query).not.toContain('limit');
    expect(params).toEqual([TENANT]);
  });
});
