import { AsyncLocalStorage } from 'async_hooks';
import postgres from 'postgres';
import { sql as drizzleSql } from 'drizzle-orm';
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
    // prepare false: Supavisor transaction mode (port 6543) does not support
    // named prepared statements; postgres.js enables them by default.
    _sql = postgres(url, {
      max: 10,
      idle_timeout: 30,
      prepare: false,
      ssl: { rejectUnauthorized: false },
    });
  }
  return _sql;
}

/**
 * ONLY entry-point for @tenant data access.
 * Opens a Drizzle transaction, sets app.tenant_id (SET LOCAL — transaction-scoped),
 * and passes the tx HubDb to fn. All tenant queries must flow through this wrapper.
 * Bypassing it is a P0 security defect, except for narrowly scoped bootstrap-authentication
 * functions that cannot know tenant_id yet and are explicitly implemented as locked SECURITY DEFINER functions.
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
