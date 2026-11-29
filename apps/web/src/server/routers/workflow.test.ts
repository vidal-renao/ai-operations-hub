import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { HubDb } from '@hub/db';
import { workflowRouter } from './workflow';

const mocks = vi.hoisted(() => ({
  getOrganizationBySlug: vi.fn(), withTenant: vi.fn(), audit: vi.fn(),
  listWorkflows: vi.fn(), getWorkflow: vi.fn(), createWorkflow: vi.fn(), updateWorkflow: vi.fn(),
  createWorkflowRun: vi.fn(), getWorkflowRun: vi.fn(), listWorkflowRuns: vi.fn(),
}));
vi.mock('@hub/db', () => mocks);

const runId = '11111111-1111-4111-8111-111111111111';
const workflowId = '22222222-2222-4222-8222-222222222222';
const caller = workflowRouter.createCaller({ actorId: 'user-id', tenantSlug: 'hotel-a', userPermissions: ['ai.workflows.manage'] });

const historical = {
  id: runId, tenantId: 'tenant-id', workflowId, status: 'failed', attempts: 2, maxAttempts: 3,
  error: 'private@example.invalid secret-token',
  steps: [
    { nodeId: 'trigger', nodeType: 'trigger', name: 'Started', status: 'ok', output: { ticketId: 'ticket-id' } },
    { nodeId: 'ai', nodeType: 'ai', name: 'Classify', status: 'error', error: 'Bearer secret-token' },
  ],
};

beforeEach(() => {
  vi.resetAllMocks();
  mocks.getOrganizationBySlug.mockResolvedValue({ id: 'tenant-id' });
  mocks.withTenant.mockImplementation(async <T>(_tenantId: string, operation: (db: HubDb) => Promise<T>) => operation({} as HubDb));
});

describe('Workflow API historical error redaction', () => {
  it('redacts run and step exceptions while preserving status, attempts and successful outputs', async () => {
    mocks.getWorkflowRun.mockResolvedValue(historical);
    const result = await caller.getRun({ tenantSlug: 'hotel-a', runId });
    expect(result).toMatchObject({
      id: runId, status: 'failed', attempts: 2, maxAttempts: 3, error: 'workflow_run_failed',
      steps: [historical.steps[0], { nodeId: 'ai', nodeType: 'ai', name: 'Classify', status: 'error', error: 'workflow_step_failed' }],
    });
    expect(JSON.stringify(result)).not.toContain('secret-token');
    expect(JSON.stringify(result)).not.toContain('private@example.invalid');
    expect(historical.error).toContain('private@example.invalid');
  });

  it('redacts every historical row returned by listRuns', async () => {
    mocks.listWorkflowRuns.mockResolvedValue([historical, { ...historical, id: workflowId, status: 'queued' }]);
    const result = await caller.listRuns({ tenantSlug: 'hotel-a', workflowId });
    expect(result).toHaveLength(2);
    expect(result.map((run) => run.status)).toEqual(['failed', 'queued']);
    expect(result.map((run) => run.error)).toEqual(['workflow_run_failed', 'workflow_run_failed']);
    expect(JSON.stringify(result)).not.toContain('secret-token');
  });

  it('preserves the known stale-run failure category without returning the historical message', async () => {
    mocks.getWorkflowRun.mockResolvedValue({ ...historical, error: 'stale_run: reclaimed after visibility timeout', steps: [] });
    const result = await caller.getRun({ tenantSlug: 'hotel-a', runId });
    expect(result.error).toBe('workflow_run_stale');
    expect(result.steps).toEqual([]);
  });
});
