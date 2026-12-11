import { afterEach, describe, expect, it, vi } from 'vitest';
import { runnerLog } from './log';

afterEach(() => vi.restoreAllMocks());

describe('Workflow runner diagnostic logs', () => {
  it('preserves run state and safe error metadata without provider text or legacy error fields', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const fields = {
      runId: 'run-id', tenantId: 'tenant-id', status: 'failed', attempt: 3,
      err: Object.assign(new Error('private@example.invalid secret-token'), { name: 'PostgresError', code: '23505' }),
      error: 'private legacy provider response',
    };
    runnerLog('error', 'run failed permanently', fields);
    const line = spy.mock.calls[0]![0] as string;
    expect(JSON.parse(line)).toMatchObject({
      src: 'workflow-runner', level: 'error', msg: 'run failed permanently',
      runId: 'run-id', tenantId: 'tenant-id', status: 'failed', attempt: 3,
      err: { name: 'PostgresError', code: '23505' },
    });
    expect(line).not.toContain('private');
    expect(line).not.toContain('secret-token');
    expect(JSON.parse(line)).not.toHaveProperty('error');
  });

  it('preserves retry timing and drops arbitrary fields outside the runner log contract', () => {
    const spy = vi.spyOn(console, 'log').mockImplementation(() => {});
    const fields = {
      runId: 'run-id', tenantId: 'tenant-id', status: 'queued', attempt: 1,
      durationMs: 50, retryInSeconds: 30, responseBody: 'private provider body',
    };
    runnerLog('warn', 'run requeued with backoff', fields);
    expect(JSON.parse(spy.mock.calls[0]![0] as string)).toMatchObject({
      level: 'warn', status: 'queued', attempt: 1, durationMs: 50, retryInSeconds: 30,
    });
    expect(spy.mock.calls[0]![0]).not.toContain('private');
  });
});
