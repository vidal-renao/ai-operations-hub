import { AsyncLocalStorage } from 'async_hooks';
import postgres from 'postgres';
import { sql as drizzleSql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/postgres-js';
import type { PostgresJsQueryResultHKT } from 'drizzle-orm/postgres-js';
import type { PgDatabase } from 'drizzle-orm/pg-core';
import * as schema from './schema/index.js';

/**
 * A database handle or an open transaction. Since drizzle 0.45 the handle returned by `drizzle()`
 * also carries `$client`, which transactions do not have, so the shared base class is the contract.
 */
export type HubDb = PgDatabase<PostgresJsQueryResultHKT, typeof schema>;

const tenantStorage = new AsyncLocalStorage<string>();

let _sql: ReturnType<typeof postgres> | null = null;
let _serviceSql: ReturnType<typeof postgres> | null = null;

function createSql(variable: 'DATABASE_URL' | 'DATABASE_SERVICE_URL'): ReturnType<typeof postgres> {
  const url = process.env[variable];
  if (!url) throw new Error(`${variable} is required. Set it in .env.local.`);

  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error(`${variable} must be a valid PostgreSQL connection URL.`);
  }
  if (parsed.protocol !== 'postgres:' && parsed.protocol !== 'postgresql:') {
    throw new Error(`${variable} must be a valid PostgreSQL connection URL.`);
  }

  const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(parsed.hostname);
  const ca = process.env['DATABASE_CA_CERT']?.trim();
  return postgres(url, {
    max: 10,
    idle_timeout: 30,
    // Supavisor transaction mode does not support named prepared statements.
    prepare: false,
    // Use the configured CA for a private pooler, or Node's trust store by default.
    ssl: loopback ? false : { rejectUnauthorized: true, ...(ca ? { ca } : {}) },
  });
}

function getSql(): ReturnType<typeof postgres> {
  if (!_sql) _sql = createSql('DATABASE_URL');
  return _sql;
}

/**
 * ONLY entry-point for @tenant data access.
 * Opens a Drizzle transaction, sets app.tenant_id (SET LOCAL — transaction-scoped),
 * and passes the tx HubDb to fn. All tenant queries must flow through this wrapper.
 * Bypassing it is a P0 security defect.
 *
 * Uses drizzle .transaction() (not raw sql.begin) so the tx object is a full HubDb
 * that drizzle can use for result parsing. Raw postgres TransactionSql misses
 * options.parsers and throws at runtime when wrapped with drizzle().
 */
export function withTenant<T>(tenantId: string, fn: (db: HubDb) => Promise<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    void tenantStorage.run(tenantId, async () => {
      try {
        const db = getDb();
        const result = await db.transaction(async (tx) => {
          const roles = await tx.execute<{ rolsuper: boolean; rolbypassrls: boolean }>(drizzleSql`
            SELECT rolsuper, rolbypassrls FROM pg_catalog.pg_roles WHERE rolname = current_user
          `);
          const role = roles[0];
          if (roles.length !== 1 || role?.rolsuper !== false || role.rolbypassrls !== false) {
            throw new Error('DATABASE_URL must use a verified role without SUPERUSER or BYPASSRLS.');
          }
          await tx.execute(drizzleSql`SELECT set_config('app.tenant_id', ${tenantId}, true)`);
          return fn(tx);
        });
        resolve(result);
      } catch (err) {
        reject(err);
      }
    });
  });
}

/**
 * Returns the current tenant ID from AsyncLocalStorage.
 * Throws if called outside withTenant() — enforces the contract at runtime.
 */
export function requireTenantId(): string {
  const id = tenantStorage.getStore();
  if (!id) {
    throw new Error(
      'requireTenantId() called outside withTenant(). ' +
        'All @tenant DB access must be wrapped in withTenant().',
    );
  }
  return id;
}

export { getSql };

export function getDb(): HubDb {
  return drizzle(getSql(), { schema });
}

/** Internal service connection for provisioning, schema checks and queue maintenance. */
export function getServiceSql(): ReturnType<typeof postgres> {
  if (!_serviceSql) _serviceSql = createSql('DATABASE_SERVICE_URL');
  return _serviceSql;
}

/** Privileged identity, provisioning and queue access uses its own required connection. */
export function getServiceDb(): HubDb {
  return drizzle(getServiceSql(), { schema });
}
