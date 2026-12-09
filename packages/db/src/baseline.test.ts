import { beforeEach, describe, expect, it, vi } from 'vitest';
import { is } from 'drizzle-orm';
import { getTableConfig, PgTable } from 'drizzle-orm/pg-core';
import * as schema from './schema/index.js';
import { inspectDatabaseBaseline } from './baseline.js';

const mocks = vi.hoisted(() => ({ getServiceSql: vi.fn(), begin: vi.fn(), query: vi.fn() }));
vi.mock('./client.js', () => ({ getServiceSql: mocks.getServiceSql }));

interface ColumnRow {
  table_name: string;
  column_name: string;
  data_type: string;
  not_null: boolean;
  rls_enabled: boolean;
  rls_forced: boolean;
}

function completeSchema(): ColumnRow[] {
  return Object.values(schema).filter((value) => is(value, PgTable)).flatMap((table) => {
    const definition = getTableConfig(table);
    return definition.columns.map((column) => ({
      table_name: definition.name,
      column_name: column.name,
      data_type: column.getSQLType(),
      not_null: column.notNull,
      rls_enabled: true,
      rls_forced: true,
    }));
  });
}

let columns: ColumnRow[];

beforeEach(() => {
  columns = completeSchema();
  mocks.getServiceSql.mockReset().mockReturnValue({ begin: mocks.begin });
  mocks.begin.mockReset().mockImplementation(async (_options: string, operation) => operation(mocks.query));
  mocks.query.mockReset().mockImplementation(async () => columns);
});

describe('current hub baseline structural preflight', () => {
  it('uses a read-only service transaction and only system metadata for hub', async () => {
    const report = await inspectDatabaseBaseline();
    expect(report.issues).toEqual([]);
    expect(report.expectedTables).toBeGreaterThan(10);
    expect(mocks.begin).toHaveBeenCalledWith('read only', expect.any(Function));
    const [parts, namespace] = mocks.query.mock.calls[0]!;
    const query = (parts as TemplateStringsArray).join('');
    expect(query).toContain('pg_catalog.pg_class');
    expect(query).toContain('pg_catalog.pg_attribute');
    expect(query).toContain('n.nspname =');
    expect(namespace).toBe('hub');
    expect(query).not.toMatch(/\b(?:INSERT|UPDATE|DELETE|CREATE|ALTER|DROP)\b/i);
    expect(query).not.toContain('FROM hub.');
  });

  it('reports missing baseline tables instead of accepting an empty database', async () => {
    columns = [];
    const report = await inspectDatabaseBaseline();
    expect(report.issues).toContain('hub.organization is missing');
    expect(report.issues).toContain('hub.user is missing');
    expect(report.issues).toContain('hub.itsm_ticket is missing');
  });

  it('reports a missing current column', async () => {
    columns = columns.filter((column) => column.table_name !== 'user' || column.column_name !== 'provider_account_id');
    const report = await inspectDatabaseBaseline();
    expect(report.issues).toContain('hub.user.provider_account_id is missing');
  });

  it('reports a column type mismatch and lost not-null constraint', async () => {
    const column = columns.find((item) => item.table_name === 'membership' && item.column_name === 'tenant_id')!;
    column.data_type = 'text';
    column.not_null = false;
    const report = await inspectDatabaseBaseline();
    expect(report.issues).toContain('hub.membership.tenant_id has type text, expected uuid');
    expect(report.issues).toContain('hub.membership.tenant_id is missing NOT NULL');
  });

  it('reports a tenant table without enabled and forced RLS', async () => {
    for (const column of columns.filter((item) => item.table_name === 'crm_contact')) {
      column.rls_enabled = false;
      column.rls_forced = false;
    }
    const report = await inspectDatabaseBaseline();
    expect(report.issues).toContain('hub.crm_contact requires ENABLE and FORCE RLS');
  });

  it('accepts a schema-qualified pgvector type with the expected dimensions', async () => {
    const column = columns.find((item) => item.table_name === 'embedding' && item.column_name === 'embedding')!;
    column.data_type = 'extensions.vector(1024)';
    await expect(inspectDatabaseBaseline()).resolves.toMatchObject({ issues: [] });
    column.data_type = 'extensions.vector(768)';
    const report = await inspectDatabaseBaseline();
    expect(report.issues).toContain(`hub.embedding.embedding has type extensions.vector(768), expected ${schema.embedding.embedding.getSQLType()}`);
  });

  it('compares PostgreSQL numeric precision and scale independently of formatting', async () => {
    const column = columns.find((item) => item.table_name === 'msp_quote_line' && item.column_name === 'quantity')!;
    column.data_type = 'numeric(18,4)';
    await expect(inspectDatabaseBaseline()).resolves.toMatchObject({ issues: [] });

    column.data_type = 'numeric(18,3)';
    const report = await inspectDatabaseBaseline();
    expect(report.issues).toContain('hub.msp_quote_line.quantity has type numeric(18,3), expected numeric(18, 4)');
  });

  it('accepts unrelated additional hub columns and tables for inspection without modifying them', async () => {
    columns.push({ table_name: 'existing_custom_table', column_name: 'id', data_type: 'uuid', not_null: true, rls_enabled: true, rls_forced: true });
    await expect(inspectDatabaseBaseline()).resolves.toMatchObject({ issues: [] });
  });

  it('propagates failures rather than declaring an inspected baseline', async () => {
    mocks.query.mockRejectedValue(new Error('metadata unavailable'));
    await expect(inspectDatabaseBaseline()).rejects.toThrow('metadata unavailable');
  });
});
