import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { HubDb } from '@hub/db';
import type { StepRecord } from '@hub/workflow';
import { POST } from './route';

const mocks = vi.hoisted(() => ({
  getServiceDb: vi.fn(), withTenant: vi.fn(), getWorkflow: vi.fn(),
  claimPendingRuns: vi.fn(), markRunFinished: vi.fn(), appendRunStep: vi.fn(),
  requeueRun: vi.fn(), touchCronHeartbeat: vi.fn(), findRunningRuns: vi.fn(),
  reapStaleRun: vi.fn(), audit: vi.fn(), buildHandlers: vi.fn(),
}));
vi.mock('@hub/db', () => mocks);
vi.mock('@/lib/workflow/cron-auth', () => ({ verifyCronRequest: () => true }));
vi.mock('@/lib/workflow/handlers', () => ({ buildHandlers: mocks.buildHandlers }));

beforeEach(() => {
  vi.resetAllMocks();
  mocks.getServiceDb.mockReturnValue({});
  mocks.withTenant.mockImplementation(async <T>(_tenantId: string, fn: (db: HubDb) => Promise<T>) => fn({} as HubDb));
  mocks.findRunningRuns.mockResolvedValue([]);
});
afterEach(() => vi.restoreAllMocks());

describe('Workflow runner failure diagnostics', () => {
  it.each([1, 3])('keeps run transitions and redacts provider error text at attempt %i', async (attempts) => {
    const logSpy = vi.spyOn(console, attempts === 3 ? 'error' : 'log').mockImplementation(() => {});
    mocks.claimPendingRuns.mockResolvedValue([{
      id: 'run-id', tenantId: 'tenant-id', workflowId: 'workflow-id',
      triggerPayload: {}, attempts, maxAttempts: 3,
    }]);
    mocks.getWorkflow.mockRejectedValue(Object.assign(new Error('private@example.invalid Bearer secret-token'), {
      code: 'ECONNRESET',
    }));

    const response = await POST(new Request('https://hub.example/api/cron/workflow-runner', { method: 'POST' }));
    expect(await response.json()).toEqual({ processed: 1 });
    expect(mocks.touchCronHeartbeat).toHaveBeenCalledOnce();
    const transition = attempts === 3 ? mocks.markRunFinished : mocks.requeueRun;
    expect(transition).toHaveBeenCalledOnce();
    expect(JSON.stringify(transition.mock.calls)).not.toContain('secret-token');
    expect(JSON.stringify(transition.mock.calls)).toContain('workflow_run_failed');
    const line = logSpy.mock.calls[0]![0] as string;
    expect(JSON.parse(line)).toMatchObject({
      src: 'workflow-runner', runId: 'run-id', tenantId: 'tenant-id', attempt: attempts,
      status: attempts === 3 ? 'failed' : 'queued',
      err: { name: 'Error', code: 'ECONNRESET' },
    });
    expect(line).not.toContain('private@example.invalid');
    expect(line).not.toContain('secret-token');
    expect(JSON.parse(line)).not.toHaveProperty('error');
  });
  it('redacts failed step errors before persisting records produced by the workflow engine', async () => {
    mocks.claimPendingRuns.mockResolvedValue([{
      id: 'run-id', tenantId: 'tenant-id', workflowId: 'workflow-id', triggerPayload: {}, attempts: 1, maxAttempts: 3,
    }]);
    mocks.getWorkflow.mockResolvedValue({ graph: {
      version: 1,
      nodes: [
        { id: 'trigger', name: 'Started', type: 'trigger', config: { event: 'manual' } },
        { id: 'action', name: 'Extract', type: 'action', config: { action: 'ocr.extract' } },
      ],
      edges: [{ id: 'edge', from: 'trigger', to: 'action' }],
    } });
    mocks.buildHandlers.mockImplementation((_tenantId: string, _runId: string, persist: (step: StepRecord) => Promise<void>) => ({
      onStep: persist,
      action: async () => { throw new Error('private-provider-response secret-token'); },
      ai: async () => ({}), notify: async () => ({}),
    }));
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const response = await POST(new Request('https://hub.example/api/cron/workflow-runner', { method: 'POST' }));
    expect(await response.json()).toEqual({ processed: 1 });
    expect(mocks.appendRunStep).toHaveBeenCalledTimes(2);
    expect(mocks.appendRunStep.mock.calls[1]![2]).toMatchObject({ status: 'error', error: 'workflow_step_failed' });
    expect(JSON.stringify(mocks.appendRunStep.mock.calls)).not.toContain('secret-token');
    expect(JSON.stringify(mocks.requeueRun.mock.calls)).not.toContain('secret-token');
  });

});
