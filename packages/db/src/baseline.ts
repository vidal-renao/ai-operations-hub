import { is } from 'drizzle-orm';
import { getTableConfig, PgTable } from 'drizzle-orm/pg-core';
import { getServiceSql } from './client.js';
import * as schema from './schema/index.js';

export interface BaselineReport {
  expectedTables: number;
  issues: string[];
}

interface BaselineColumn {
  table_name: string;
  column_name: string | null;
  data_type: string | null;
  not_null: boolean | null;
  rls_enabled: boolean;
  rls_forced: boolean;
}

function normalizedType(type: string | null): string | null {
  return type
    ?.replace(/^(?:"[^"]+"|[a-z_][a-z_0-9]*)\.(vector\(\d+\))$/i, '$1')
    .replace(/^numeric\((\d+),\s*(-?\d+)\)$/i, 'numeric($1,$2)') ?? null;
}

/** Inventory the current hub table contract using a read-only service transaction. */
export async function inspectDatabaseBaseline(): Promise<BaselineReport> {
  const definitions = Object.values(schema)
    .filter((value) => is(value, PgTable))
    .map((table) => getTableConfig(table));
  const sql = getServiceSql();
  const columns = await sql.begin('read only', (tx) => tx<BaselineColumn[]>`
    SELECT c.relname AS table_name, a.attname AS column_name,
           pg_catalog.format_type(a.atttypid, a.atttypmod) AS data_type,
           a.attnotnull AS not_null,
           c.relrowsecurity AS rls_enabled, c.relforcerowsecurity AS rls_forced
    FROM pg_catalog.pg_class c
    JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
    LEFT JOIN pg_catalog.pg_attribute a
      ON a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped
    WHERE n.nspname = ${'hub'} AND c.relkind IN ('r', 'p')
    ORDER BY c.relname, a.attnum
  `);

  const issues: string[] = [];
  for (const table of definitions) {
    if (table.schema !== 'hub') {
      issues.push(`Declared table ${table.name} must belong to hub`);
      continue;
    }
    const actual = columns.filter((column) => column.table_name === table.name);
    if (actual.length === 0) {
      issues.push(`hub.${table.name} is missing`);
      continue;
    }

    const requiresRls = table.columns.some((column) => column.name === 'tenant_id') ||
      ['account', 'session'].includes(table.name);
    if (requiresRls && (!actual[0]!.rls_enabled || !actual[0]!.rls_forced)) {
      issues.push(`hub.${table.name} requires ENABLE and FORCE RLS`);
    }

    for (const column of table.columns) {
      const found = actual.find((item) => item.column_name === column.name);
      const path = `hub.${table.name}.${column.name}`;
      if (!found) {
        issues.push(`${path} is missing`);
        continue;
      }
      const expectedType = column.getSQLType();
      if (normalizedType(found.data_type) !== normalizedType(expectedType)) {
        issues.push(`${path} has type ${found.data_type}, expected ${expectedType}`);
      }
      if (column.notNull && found.not_null !== true) issues.push(`${path} is missing NOT NULL`);
      if (!column.notNull && found.not_null === true) issues.push(`${path} must allow NULL`);
    }
  }
  return { expectedTables: definitions.length, issues };
}
