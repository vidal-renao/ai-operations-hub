import { AsyncLocalStorage } from 'async_hooks';
import postgres from 'postgres';
import type { Sql } from 'postgres';
import { drizzle } from 'drizzle-orm/postgres-js';
import * as schema from './schema/index.js';

export type HubDb = ReturnType<typeof drizzle<typeof schema>>;

const tenantStorage = new AsyncLocalStorage<string>();

let _sql: ReturnType<typeof postgres> | null = null;

function getSql(): ReturnType<typeof postgres> {
  if (!_sql) {
    const url = process.env['DATABASE_URL'];
    if (!url) throw new Error('DATABASE_URL is required. Set it in .env.local.');
    // ssl: Supavisor (pooled URL) requires TLS on Linux/Vercel.
    // rejectUnauthorized false: Supabase pooler uses a self-signed cert.
    _sql = postgres(url, { max: 10, idle_timeout: 30, ssl: { rejectUnauthorized: false } });
  }
  return _sql;
}

/**
 * ONLY entry-point for @tenant data access.
 * Opens a transaction, sets app.tenant_id (SET LOCAL — transaction-scoped),
 * and passes a typed Drizzle instance to fn. All tenant queries must flow
 * through this wrapper. Bypassing it is a P0 security defect.
 */
export function withTenant<T>(tenantId: string, fn: (db: HubDb) => Promise<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    void tenantStorage.run(tenantId, async () => {
      try {
        const sql = getSql();
        // SAFETY: postgres sql.begin returns UnwrapPromiseArray<T>; since fn returns a single
        // Promise<T> (not an array of promises), UnwrapPromiseArray<T> === T at runtime.
        const result = await sql.begin(async (tx) => {
          await tx`SELECT set_config('app.tenant_id', ${tenantId}, true)`;
          // SAFETY: postgres TransactionSql extends Sql structurally; drizzle accepts both
          return fn(drizzle(tx as unknown as Sql, { schema }));
        });
        resolve(result as T);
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
