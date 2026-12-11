import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PgDialect } from 'drizzle-orm/pg-core';
import type { SQL } from 'drizzle-orm';

const mocks = vi.hoisted(() => ({
  postgres: vi.fn(),
  drizzle: vi.fn(),
  execute: vi.fn(),
  transaction: vi.fn(),
}));

vi.mock('postgres', () => ({ default: mocks.postgres }));
vi.mock('drizzle-orm/postgres-js', () => ({ drizzle: mocks.drizzle }));

const RUNTIME_URL = 'postgresql://runtime:example@db.example/hub';
const SERVICE_URL = 'postgresql://service:example@db.example/hub';
const TENANT_ID = '52990dd4-7f3d-49dd-8ed2-beab4ce96f59';
const dialect = new PgDialect();

beforeEach(() => {
  vi.resetModules();
  vi.stubEnv('DATABASE_URL', RUNTIME_URL);
  vi.stubEnv('DATABASE_SERVICE_URL', SERVICE_URL);
  vi.stubEnv('DATABASE_CA_CERT', undefined);
  mocks.postgres.mockReset().mockImplementation(() => ({}));
  mocks.drizzle.mockReset().mockImplementation(() => ({ transaction: mocks.transaction }));
  mocks.execute.mockReset().mockResolvedValue([]);
  mocks.transaction.mockReset().mockImplementation(async (fn) => fn({ execute: mocks.execute }));
});

afterEach(() => vi.unstubAllEnvs());

describe('separate database connections', () => {
  it('requires the service URL even when the runtime URL exists', async () => {
    vi.stubEnv('DATABASE_SERVICE_URL', '');
    const client = await import('./client.js');
    expect(() => client.getServiceDb()).toThrow('DATABASE_SERVICE_URL is required');
    expect(mocks.postgres).not.toHaveBeenCalled();
  });

  it('requires the runtime URL even when the service URL exists', async () => {
    vi.stubEnv('DATABASE_URL', '');
    const client = await import('./client.js');
    expect(() => client.getDb()).toThrow('DATABASE_URL is required');
    expect(mocks.postgres).not.toHaveBeenCalled();
  });

  it('creates and caches separate connections with the matching URL and verified TLS', async () => {
    const client = await import('./client.js');
    client.getDb();
    client.getServiceDb();
    expect(client.getServiceSql()).toBe(mocks.postgres.mock.results[1]!.value);
    client.getDb();
    client.getServiceDb();
    expect(mocks.postgres).toHaveBeenCalledTimes(2);
    expect(mocks.postgres).toHaveBeenNthCalledWith(1, RUNTIME_URL, {
      max: 10, idle_timeout: 30, prepare: false, ssl: { rejectUnauthorized: true },
    });
    expect(mocks.postgres).toHaveBeenNthCalledWith(2, SERVICE_URL, {
      max: 10, idle_timeout: 30, prepare: false, ssl: { rejectUnauthorized: true },
    });
  });

  it.each(['localhost', '127.0.0.1', '[::1]'])('allows plaintext PostgreSQL only for loopback %s', async (host) => {
    vi.stubEnv('DATABASE_URL', `postgresql://runtime:example@${host}:54322/hub`);
    const client = await import('./client.js');
    client.getDb();
    expect(mocks.postgres).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({ ssl: false }));
  });

  it('keeps verified TLS when a remote URL requests sslmode=disable', async () => {
    vi.stubEnv('DATABASE_URL', `${RUNTIME_URL}?sslmode=disable`);
    const client = await import('./client.js');
    client.getDb();
    expect(mocks.postgres).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({
      ssl: { rejectUnauthorized: true },
    }));
  });

  it('uses the configured CA for remote connections while still verifying TLS', async () => {
    const ca = '-----BEGIN CERTIFICATE-----\ntrusted-test-ca\n-----END CERTIFICATE-----';
    vi.stubEnv('DATABASE_CA_CERT', ca);
    const client = await import('./client.js');
    client.getDb();
    client.getServiceDb();
    expect(mocks.postgres).toHaveBeenNthCalledWith(1, RUNTIME_URL, expect.objectContaining({
      ssl: { ca, rejectUnauthorized: true },
    }));
    expect(mocks.postgres).toHaveBeenNthCalledWith(2, SERVICE_URL, expect.objectContaining({
      ssl: { ca, rejectUnauthorized: true },
    }));
  });
});

describe('withTenant runtime role verification', () => {
  it('checks the role inside the transaction before installing tenant context and invoking user queries', async () => {
    mocks.execute.mockResolvedValueOnce([{ rolsuper: false, rolbypassrls: false }]);
    const client = await import('./client.js');
    const callback = vi.fn(async (db) => {
      expect(db.execute).toBe(mocks.execute);
      expect(mocks.execute).toHaveBeenCalledTimes(2);
      expect(client.requireTenantId()).toBe(TENANT_ID);
      return 'tenant result';
    });
    await expect(client.withTenant(TENANT_ID, callback)).resolves.toBe('tenant result');
    expect(callback).toHaveBeenCalledOnce();
    const roleQuery = dialect.sqlToQuery(mocks.execute.mock.calls[0]![0] as SQL);
    expect(roleQuery.sql).toContain('pg_roles');
    expect(roleQuery.sql).toContain('current_user');
    const tenantQuery = dialect.sqlToQuery(mocks.execute.mock.calls[1]![0] as SQL);
    expect(tenantQuery.sql).toContain("set_config('app.tenant_id'");
    expect(tenantQuery.params).toEqual([TENANT_ID]);
    expect(() => client.requireTenantId()).toThrow('outside withTenant');
  });

  it.each([
    { name: 'superuser', rows: [{ rolsuper: true, rolbypassrls: false }] },
    { name: 'BYPASSRLS role', rows: [{ rolsuper: false, rolbypassrls: true }] },
    { name: 'unresolved role', rows: [] },
    { name: 'incomplete role metadata', rows: [{ rolsuper: false }] },
  ])('rejects $name before running user queries', async ({ rows }) => {
    mocks.execute.mockResolvedValueOnce(rows);
    const client = await import('./client.js');
    const callback = vi.fn();
    await expect(client.withTenant(TENANT_ID, callback)).rejects.toThrow('DATABASE_URL');
    expect(callback).not.toHaveBeenCalled();
    expect(mocks.execute).toHaveBeenCalledOnce();
  });

  it('propagates role introspection errors without running user queries', async () => {
    const failure = new Error('role metadata unavailable');
    mocks.execute.mockRejectedValueOnce(failure);
    const client = await import('./client.js');
    const callback = vi.fn();
    await expect(client.withTenant(TENANT_ID, callback)).rejects.toBe(failure);
    expect(callback).not.toHaveBeenCalled();
  });

  it('propagates callback failures after the role and tenant context are verified', async () => {
    mocks.execute.mockResolvedValueOnce([{ rolsuper: false, rolbypassrls: false }]);
    const client = await import('./client.js');
    const failure = new Error('tenant operation failed');
    await expect(client.withTenant(TENANT_ID, async () => { throw failure; })).rejects.toBe(failure);
    expect(mocks.execute).toHaveBeenCalledTimes(2);
  });

  it('verifies each new transaction instead of trusting a previously checked pool connection', async () => {
    mocks.execute.mockResolvedValueOnce([{ rolsuper: false, rolbypassrls: false }]);
    mocks.execute.mockResolvedValueOnce([]);
    mocks.execute.mockResolvedValueOnce([{ rolsuper: false, rolbypassrls: true }]);
    const client = await import('./client.js');
    await client.withTenant(TENANT_ID, async () => 'first');
    const callback = vi.fn();
    await expect(client.withTenant(TENANT_ID, callback)).rejects.toThrow('DATABASE_URL');
    expect(callback).not.toHaveBeenCalled();
    expect(mocks.transaction).toHaveBeenCalledTimes(2);
  });
});
