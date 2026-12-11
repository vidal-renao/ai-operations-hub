import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({
  role: [{ rolsuper: false, rolbypassrls: false }] as Array<Record<string, unknown>>,
  visibleCount: '1',
  leaked: [] as Array<{ id: string }>,
  serviceQuery: vi.fn(),
  runtimeQuery: vi.fn(),
  serviceEnd: vi.fn(),
  runtimeEnd: vi.fn(),
  runtimeBegin: vi.fn(),
  getServiceSql: vi.fn(),
  getSql: vi.fn(),
}));

vi.mock('../client.js', () => ({ getServiceSql: state.getServiceSql, getSql: state.getSql }));
// A regression to constructing an independent SQL connection must never reach a network.
vi.mock('postgres', () => ({ default: () => { throw new Error('Use the shared SQL clients'); } }));

const originalExitCode = process.exitCode;

beforeEach(() => {
  vi.resetModules();
  vi.stubEnv('DATABASE_URL', 'postgresql://runtime:example@localhost/hub');
  vi.stubEnv('DATABASE_SERVICE_URL', 'postgresql://service:example@localhost/hub');
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
  process.exitCode = undefined;
  state.role = [{ rolsuper: false, rolbypassrls: false }];
  state.visibleCount = '1';
  state.leaked = [];
  state.serviceEnd.mockReset().mockResolvedValue(undefined);
  state.runtimeEnd.mockReset().mockResolvedValue(undefined);
  state.serviceQuery.mockReset().mockImplementation(async (parts: TemplateStringsArray) => {
    const query = parts.join('');
    if (query.includes('pg_class')) return [{ relrowsecurity: true, relforcerowsecurity: true }];
    if (query.includes('pg_policies')) return [{ policyname: 'tenant_isolation', qual: 'false' }];
    if (query.includes('SELECT id FROM hub.organization')) return [{ id: 'tenant-a' }, { id: 'tenant-b' }];
    if (query.includes('count(*)')) return [{ count: '1' }];
    throw new Error('Unexpected service query');
  });
  state.runtimeQuery.mockReset().mockImplementation(async (parts: TemplateStringsArray) => {
    const query = parts.join('');
    if (query.includes('pg_roles')) return state.role;
    if (query.includes('set_config')) return [];
    if (query.includes('count(*)')) return [{ count: state.visibleCount }];
    if (query.includes('SELECT id FROM hub.role')) return state.leaked;
    throw new Error('Unexpected runtime query');
  });
  state.runtimeBegin.mockReset().mockImplementation(async (callback) => callback(state.runtimeQuery));
  state.getServiceSql.mockReset().mockReturnValue(Object.assign(state.serviceQuery, { end: state.serviceEnd }));
  state.getSql.mockReset().mockReturnValue(Object.assign(state.runtimeQuery, {
    begin: state.runtimeBegin, end: state.runtimeEnd,
  }));
});

afterEach(() => {
  process.exitCode = originalExitCode;
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

async function runCheck(): Promise<void> {
  await import('./check.js');
  await vi.waitFor(() => {
    expect(state.serviceEnd).toHaveBeenCalledOnce();
    expect(state.runtimeEnd).toHaveBeenCalledOnce();
  });
}

describe('rls-check uses the actual runtime connection', () => {
  it('uses service introspection and verifies runtime same-tenant visibility before the cross-tenant attempt', async () => {
    await runCheck();
    expect(process.exitCode).toBeUndefined();
    expect(state.runtimeBegin).toHaveBeenCalledOnce();
    const queries = state.runtimeQuery.mock.calls.map(([parts]) => (parts as TemplateStringsArray).join(''));
    expect(queries[0]).toContain('pg_catalog.pg_roles');
    expect(queries[0]).toContain('current_user');
    expect(queries.join(' ')).not.toContain('SET LOCAL ROLE');
    expect(queries.join(' ')).not.toContain('authenticated');
    const contextChanges = state.runtimeQuery.mock.calls.filter(([parts]) => (parts as TemplateStringsArray).join('').includes('set_config'));
    expect(contextChanges.map((call) => call[1])).toEqual(['tenant-a', 'tenant-b']);
    expect(console.log).toHaveBeenCalledWith(expect.stringContaining('rls-check passed'));
  });

  it.each([
    { name: 'superuser', role: [{ rolsuper: true, rolbypassrls: false }] },
    { name: 'BYPASSRLS', role: [{ rolsuper: false, rolbypassrls: true }] },
    { name: 'unverified role', role: [] },
  ])('rejects $name and closes both connections', async ({ role }) => {
    state.role = role;
    await runCheck();
    await vi.waitFor(() => expect(process.exitCode).toBe(1));
    expect(state.runtimeQuery).toHaveBeenCalledOnce();
    expect(console.error).toHaveBeenCalledWith('rls-check crashed:', expect.stringContaining('DATABASE_URL'));
  });

  it('fails instead of accepting a policy that hides every tenant row', async () => {
    state.visibleCount = '0';
    await runCheck();
    await vi.waitFor(() => expect(process.exitCode).toBe(1));
    expect(console.error).toHaveBeenCalledWith(expect.stringContaining('cannot read its own tenant'));
  });

  it('fails on a runtime cross-tenant leak', async () => {
    state.leaked = [{ id: 'tenant-a-role' }];
    await runCheck();
    await vi.waitFor(() => expect(process.exitCode).toBe(1));
    expect(console.error).toHaveBeenCalledWith(expect.stringContaining('CROSS-TENANT LEAK'));
  });

  it('closes both connections when service introspection fails', async () => {
    state.serviceQuery.mockRejectedValueOnce(new Error('schema metadata unavailable'));
    await runCheck();
    await vi.waitFor(() => expect(process.exitCode).toBe(1));
    expect(state.runtimeBegin).not.toHaveBeenCalled();
    expect(console.error).toHaveBeenCalledWith('rls-check crashed:', 'schema metadata unavailable');
  });
});
