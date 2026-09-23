import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  audit: vi.fn(),
  claimSlaBreach: vi.fn(),
  createWorkflowRun: vi.fn(),
  getOrCreateSystemWorkflow: vi.fn(),
  listOverdueSlaCandidates: vi.fn(),
  withTenant: vi.fn(),
}));

vi.mock('@hub/db', () => mocks);
vi.mock('@hub/workflow', () => ({
  slaBreachWorkflowGraph: { version: 1, nodes: [], edges: [] },
}));

import { enqueueOverdueSlaRuns } from './sla-escalation';

describe('enqueueOverdueSlaRuns', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.withTenant.mockImplementation(async (_tenantId, callback) => callback({}));
    mocks.getOrCreateSystemWorkflow.mockResolvedValue({ id: 'workflow-1' });
    mocks.createWorkflowRun.mockResolvedValue({ id: 'run-1' });
  });

  it('claims each candidate and enqueues one audited workflow run for a successful claim', async () => {
    mocks.listOverdueSlaCandidates.mockResolvedValue([
      { id: 'ticket-1', tenantId: 'tenant-1' },
      { id: 'ticket-2', tenantId: 'tenant-1' },
    ]);
    mocks.claimSlaBreach
      .mockResolvedValueOnce({
        id: 'ticket-1',
        ticketNumber: 42,
        title: 'Database unavailable',
        priority: 'critical',
      })
      .mockResolvedValueOnce(null);

    await expect(enqueueOverdueSlaRuns({} as never, 7)).resolves.toBe(1);

    expect(mocks.listOverdueSlaCandidates).toHaveBeenCalledWith({}, 7);
    expect(mocks.withTenant).toHaveBeenCalledTimes(2);
    expect(mocks.getOrCreateSystemWorkflow).toHaveBeenCalledTimes(1);
    expect(mocks.createWorkflowRun).toHaveBeenCalledWith({}, expect.objectContaining({
      tenantId: 'tenant-1',
      workflowId: 'workflow-1',
      status: 'queued',
      triggerPayload: expect.objectContaining({ ticketId: 'ticket-1', ticketNumber: 42 }),
    }));
    expect(mocks.audit).toHaveBeenCalledWith({}, expect.objectContaining({
      tenantId: 'tenant-1',
      action: 'itsm.ticket.sla_breached',
      entityId: 'ticket-1',
    }));
  });

  it('does not create a run when another worker already claimed the breach', async () => {
    mocks.listOverdueSlaCandidates.mockResolvedValue([{ id: 'ticket-1', tenantId: 'tenant-1' }]);
    mocks.claimSlaBreach.mockResolvedValue(null);

    await expect(enqueueOverdueSlaRuns({} as never)).resolves.toBe(0);

    expect(mocks.getOrCreateSystemWorkflow).not.toHaveBeenCalled();
    expect(mocks.createWorkflowRun).not.toHaveBeenCalled();
    expect(mocks.audit).not.toHaveBeenCalled();
  });
});
