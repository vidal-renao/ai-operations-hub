import type { RemoteCallback } from 'drizzle-orm/pg-proxy';

/**
 * drizzle >=0.45 schema-qualifies column references (`"hub"."t"."c"`), 0.33 emitted `"t"."c"`.
 * Query-shape assertions in tests are written against the table-qualified form. Only the schema
 * prefix of column references is removed; table references (`from "hub"."t"`) are unchanged, so
 * tenant predicates, joins and ordering are asserted exactly as before.
 */
export function tableQualified(query: string): string {
  return query.replace(/"hub"\.(?="[^"]+"\.")/g, '');
}

/** Wraps a recording callback for `drizzle()` from pg-proxy so it records table-qualified SQL. */
export function recordTableQualified<T extends (query: string, params: unknown[], method: 'all' | 'execute') => ReturnType<RemoteCallback>>(
  record: T,
): RemoteCallback {
  return (query, params, method) => record(tableQualified(query), params, method);
}
