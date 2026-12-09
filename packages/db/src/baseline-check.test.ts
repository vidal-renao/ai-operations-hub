import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ getServiceSql: vi.fn(), inspect: vi.fn(), end: vi.fn() }));
vi.mock('./client.js', () => ({ getServiceSql: mocks.getServiceSql }));
vi.mock('./baseline.js', () => ({ inspectDatabaseBaseline: mocks.inspect }));
const originalExitCode = process.exitCode;

beforeEach(() => {
  vi.resetModules();
  process.exitCode = undefined;
  mocks.getServiceSql.mockReset().mockReturnValue({ end: mocks.end });
  mocks.inspect.mockReset().mockResolvedValue({ expectedTables: 21, issues: [] });
  mocks.end.mockReset().mockResolvedValue(undefined);
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  process.exitCode = originalExitCode;
  vi.restoreAllMocks();
});

describe('baseline structural preflight command', () => {
  it('reports a matched inventory and closes its connection', async () => {
    await import('./baseline-check.js');
    await vi.waitFor(() => expect(mocks.end).toHaveBeenCalledOnce());
    expect(process.exitCode).toBeUndefined();
    expect(console.log).toHaveBeenCalledWith(expect.stringContaining('21 declared hub tables'));
    expect(console.log).toHaveBeenCalledWith(expect.stringContaining('constraints, triggers and grants'));
  });

  it('fails and closes its connection when the current schema differs', async () => {
    mocks.inspect.mockResolvedValue({ expectedTables: 21, issues: ['hub.organization is missing'] });
    await import('./baseline-check.js');
    await vi.waitFor(() => expect(mocks.end).toHaveBeenCalledOnce());
    expect(process.exitCode).toBe(1);
    expect(console.error).toHaveBeenCalledWith('[baseline] hub.organization is missing');
  });

  it('fails and closes its connection when inspection cannot complete', async () => {
    mocks.inspect.mockRejectedValue(new Error('catalog unavailable'));
    await import('./baseline-check.js');
    await vi.waitFor(() => expect(process.exitCode).toBe(1));
    expect(mocks.end).toHaveBeenCalledOnce();
    expect(console.error).toHaveBeenCalledWith('[baseline] Inspection failed:', 'catalog unavailable');
  });

  it('fails before inspection when the explicit service connection is missing', async () => {
    mocks.getServiceSql.mockImplementation(() => { throw new Error('DATABASE_SERVICE_URL is required'); });
    await import('./baseline-check.js');
    await vi.waitFor(() => expect(process.exitCode).toBe(1));
    expect(mocks.inspect).not.toHaveBeenCalled();
    expect(mocks.end).not.toHaveBeenCalled();
    expect(console.error).toHaveBeenCalledWith('[baseline] Inspection failed:', 'DATABASE_SERVICE_URL is required');
  });
});
