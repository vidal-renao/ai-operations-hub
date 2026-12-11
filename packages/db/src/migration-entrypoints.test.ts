import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const getServiceSql = vi.hoisted(() => vi.fn());
vi.mock('./client.js', () => ({ getServiceSql }));
const originalExitCode = process.exitCode;

beforeEach(() => {
  vi.resetModules();
  process.exitCode = undefined;
  vi.stubEnv('DATABASE_URL', 'postgresql://runtime:example@localhost/hub');
  vi.stubEnv('DATABASE_SERVICE_URL', 'postgresql://service:example@localhost/hub');
  getServiceSql.mockReset().mockImplementation(() => { throw new Error('Unexpected connection'); });
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  process.exitCode = originalExitCode;
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('migration entrypoints with incomplete historical baseline', () => {
  it('fails db:migrate explicitly before opening a database connection', async () => {
    await import('./migrate.js');
    expect(process.exitCode).toBe(1);
    expect(getServiceSql).not.toHaveBeenCalled();
    expect(console.error).toHaveBeenCalledWith(expect.stringContaining('baseline'));
  });

  it('fails rls:apply explicitly instead of reporting successful policy installation', async () => {
    await import('./rls/apply.js');
    expect(process.exitCode).toBe(1);
    expect(getServiceSql).not.toHaveBeenCalled();
    expect(console.error).toHaveBeenCalledWith(expect.stringContaining('versioned SQL'));
  });
});
