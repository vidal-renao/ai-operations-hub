import { beforeEach, describe, expect, it, vi } from 'vitest';
import { drizzle } from 'drizzle-orm/pg-proxy';
import { getTableConfig } from 'drizzle-orm/pg-core';
import type { HubDb } from '../client.js';
import { crmAccount, crmContact } from '../schema/crm.js';
import {
  listCrmAccounts, listCrmContacts, listCrmAccountOptions,
  getCrmAccount, getCrmContact, createCrmAccount, createCrmContact,
  updateCrmAccount, updateCrmContact,
} from './crm.js';

const TENANT = 'b9f19212-6146-46c5-9b3b-925f573667fd';
const ID = '745adfe9-f700-4366-8718-fbe72e841b58';
const ACCOUNT = 'dfdf7d65-a0b7-46a0-b21a-643097f29c7e';
const DATE = '2026-11-29T12:00:00Z';
let rows: unknown[][] = [];
const execute = vi.fn<(query: string, params: unknown[]) => Promise<{ rows: unknown[][] }>>()
  .mockImplementation(async () => ({ rows }));
const db = drizzle(execute) as unknown as HubDb;

function record(kind: string): unknown[] {
  const data = [ID, TENANT, 'Acme', null, null, null];
  if (kind === 'contact') data.push(ACCOUNT);
  return [...data, DATE, DATE];
}

beforeEach(() => {
  rows = [];
  execute.mockClear();
});

describe.each([
  { entity: 'account', table: 'crm_account', list: listCrmAccounts, get: getCrmAccount, create: createCrmAccount, update: updateCrmAccount },
  { entity: 'contact', table: 'crm_contact', list: listCrmContacts, get: getCrmContact, create: createCrmContact, update: updateCrmContact },
])('CRM $entity — explicit tenant scoping', ({ entity, table, list, get, create, update }) => {
  it('lists only the specified tenant with deterministic pagination', async () => {
    rows = [record(entity)];
    const result = await list(db, TENANT, { limit: 10, offset: 20 });
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({ id: ID, tenantId: TENANT, name: 'Acme', email: null, phone: null, notes: null });
    const [query, params] = execute.mock.calls[0]!;
    expect(query).toContain(`from "hub"."${table}"`);
    expect(query).toContain(`where "${table}"."tenant_id" = $1`);
    expect(query).toContain(`order by "${table}"."created_at" desc, "${table}"."id" desc`);
    expect(params).toEqual([TENANT, 10, 20]);
  });

  it('defaults to a bounded first page', async () => {
    await expect(list(db, TENANT)).resolves.toEqual([]);
    const [query, params] = execute.mock.calls[0]!;
    expect(query).toContain('limit $2');
    expect(params).toEqual([TENANT, 50]);
  });

  it('searches name, email and phone with a prepared literal ILIKE pattern', async () => {
    const search = "Acme%_\\' OR 1=1 --";
    await list(db, TENANT, { query: search });
    const [query, params] = execute.mock.calls[0]!;
    expect(query).not.toContain(search);
    expect(query).toContain(`"${table}"."tenant_id" = $1`);
    expect(query).toContain(`"${table}"."name" ilike $2`);
    expect(query).toContain(`"${table}"."email" ilike $3`);
    expect(query).toContain(`"${table}"."phone" ilike $4`);
    expect(params).toEqual([TENANT, "%Acme\\%\\_\\\\' OR 1=1 --%", "%Acme\\%\\_\\\\' OR 1=1 --%", "%Acme\\%\\_\\\\' OR 1=1 --%", 50]);
  });

  it('ignores an empty trimmed search without changing tenant scope', async () => {
    await list(db, TENANT, { query: '  ' });
    const [query, params] = execute.mock.calls[0]!;
    expect(query).not.toContain('ilike');
    expect(params).toEqual([TENANT, 50]);
  });

  it.each([
    { limit: 0 }, { limit: -1 }, { limit: 101 }, { limit: 1.5 },
    { limit: Number.NaN }, { offset: -1 }, { offset: 1.5 }, { offset: Number.POSITIVE_INFINITY },
  ])('rejects invalid pagination %j before executing SQL', async (filters) => {
    await expect(list(db, TENANT, filters)).rejects.toBeInstanceOf(RangeError);
    expect(execute).not.toHaveBeenCalled();
  });

  it('gets a row using both tenant and record id', async () => {
    rows = [record(entity)];
    await expect(get(db, TENANT, ID)).resolves.toMatchObject({ id: ID, tenantId: TENANT });
    const [query, params] = execute.mock.calls[0]!;
    expect(query).toContain(`"${table}"."tenant_id" = $1`);
    expect(query).toContain(`"${table}"."id" = $2`);
    expect(params).toEqual([TENANT, ID, 1]);
  });

  it('returns null when the tenant-scoped row does not exist', async () => {
    await expect(get(db, TENANT, ID)).resolves.toBeNull();
  });

  it('creates a row in the supplied tenant and returns nullable fields', async () => {
    rows = [record(entity)];
    await expect(create(db, { tenantId: TENANT, name: 'Acme', email: null, phone: null, notes: null }))
      .resolves.toMatchObject({ id: ID, tenantId: TENANT, email: null });
    const [query, params] = execute.mock.calls[0]!;
    expect(query).toContain(`insert into "hub"."${table}"`);
    expect(query).toContain('returning');
    expect(params).toContain(TENANT);
    expect(params).toContain('Acme');
    expect(params).toContain(null);
  });

  it('fails an insert that returns no row', async () => {
    await expect(create(db, { tenantId: TENANT, name: 'Acme' })).rejects.toThrow('insert returned no row');
  });

  it('updates only the scoped record, preserves null and sets its own updated time', async () => {
    rows = [record(entity)];
    await expect(update(db, TENANT, ID, { email: null, notes: 'Changed' })).resolves.toMatchObject({ id: ID });
    const [query, params] = execute.mock.calls[0]!;
    expect(query).toContain(`update "hub"."${table}"`);
    expect(query).toMatch(/where \("\w+"\."tenant_id" = \$\d+ and "\w+"\."id" = \$\d+\)/);
    expect(query).toContain('"updated_at" =');
    expect(query).not.toContain('"name" =');
    expect(params).toContain(null);
    expect(params).toContain('Changed');
    expect(params).toContain(TENANT);
    expect(params).toContain(ID);
  });

  it('returns null for an update outside the selected tenant', async () => {
    await expect(update(db, TENANT, ID, { name: 'Updated' })).resolves.toBeNull();
  });

  it('ignores immutable columns supplied by a runtime caller', async () => {
    rows = [record(entity)];
    await update(db, TENANT, ID, { name: 'Allowed', tenantId: 'forbidden', id: 'forbidden', createdAt: new Date(0) } as { name: string });
    const [query, params] = execute.mock.calls[0]!;
    const setClause = query.split(' where ')[0]!;
    expect(setClause).not.toContain('"tenant_id" =');
    expect(setClause).not.toContain('"id" =');
    expect(setClause).not.toContain('"created_at" =');
    expect(params).not.toContain('forbidden');
  });
});

describe('CRM contact account association', () => {
  it('creates a contact with an explicitly selected account', async () => {
    rows = [record('contact')];
    await expect(createCrmContact(db, { tenantId: TENANT, name: 'Acme', accountId: ACCOUNT }))
      .resolves.toMatchObject({ accountId: ACCOUNT });
    expect(execute.mock.calls[0]![1]).toContain(ACCOUNT);
  });

  it('allows clearing the account association', async () => {
    rows = [[ID, TENANT, 'Acme', null, null, null, null, DATE, DATE]];
    await expect(updateCrmContact(db, TENANT, ID, { accountId: null })).resolves.toMatchObject({ accountId: null });
    expect(execute.mock.calls[0]![0]).toContain('"account_id" =');
    expect(execute.mock.calls[0]![1]).toContain(null);
  });

  it('defines a composite account foreign key within the same tenant', () => {
    const config = getTableConfig(crmContact);
    const constraint = config.foreignKeys.find((key) => key.getName() === 'crm_contact_account_tenant_fk')!;
    expect(constraint.reference().columns.map((column) => column.name)).toEqual(['account_id', 'tenant_id']);
    expect(constraint.reference().foreignColumns.map((column) => column.name)).toEqual(['id', 'tenant_id']);
    expect(constraint.onDelete).toBe('restrict');
    const accountConfig = getTableConfig(crmAccount);
    expect(accountConfig.uniqueConstraints.some((key) => key.name === 'crm_account_id_tenant_unique')).toBe(true);
  });
});

describe('CRM account choices', () => {
  it('returns all account IDs and names for the tenant with stable display ordering', async () => {
    rows = [[ID, 'Acme'], [ACCOUNT, 'Other']];
    await expect(listCrmAccountOptions(db, TENANT)).resolves.toEqual([{ id: ID, name: 'Acme' }, { id: ACCOUNT, name: 'Other' }]);
    const [query, params] = execute.mock.calls[0]!;
    expect(query).toContain('select "id", "name" from "hub"."crm_account"');
    expect(query).toContain('order by "crm_account"."name" asc, "crm_account"."id" asc');
    expect(query).not.toContain('"email"');
    expect(query).not.toContain('limit');
    expect(params).toEqual([TENANT]);
  });
});
