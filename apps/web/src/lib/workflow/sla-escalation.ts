import {
  audit,
  claimSlaBreach,
  createWorkflowRun,
  getOrCreateSystemWorkflow,
  listOverdueSlaCandidates,
  withTenant,
  type HubDb,
} from '@hub/db';
import { slaBreachWorkflowGraph } from '@hub/workflow';

const SLA_WORKFLOW_NAME = 'SLA Breach Escalation';
const SLA_ACTOR = 'sla-monitor';

/**
 * Scans overdue tickets globally, then re-enters tenant-scoped transactions.
 * claimSlaBreach() is the idempotency guard; the marker, workflow definition,
 * run and audit entry commit together or roll back together.
 */
export async function enqueueOverdueSlaRuns(db: HubDb, limit = 10): Promise<number> {
  const candidates = await listOverdueSlaCandidates(db, limit);
  let enqueued = 0;

  for (const candidate of candidates) {
    const runId = await withTenant(candidate.tenantId, async (tenantDb) => {
      const ticket = await claimSlaBreach(tenantDb, candidate.id);
      if (!ticket) return null;

      const workflow = await getOrCreateSystemWorkflow(tenantDb, {
        tenantId: candidate.tenantId,
        name: SLA_WORKFLOW_NAME,
        description: 'System workflow: post an escalation comment when a ticket breaches its SLA.',
        status: 'active',
        graph: slaBreachWorkflowGraph,
      });
      const run = await createWorkflowRun(tenantDb, {
        tenantId: candidate.tenantId,
        workflowId: workflow.id,
        status: 'queued',
        triggerPayload: {
          ticketId: ticket.id,
          ticketNumber: ticket.ticketNumber,
          title: ticket.title,
          priority: ticket.priority,
        },
        steps: [],
      });
      await audit(tenantDb, {
        tenantId: candidate.tenantId,
        actorId: SLA_ACTOR,
        action: 'itsm.ticket.sla_breached',
        entityType: 'itsm_ticket',
        entityId: ticket.id,
        payload: { workflowId: workflow.id, runId: run.id, ticketNumber: ticket.ticketNumber },
      });
      return run.id;
    });

    if (runId) enqueued += 1;
  }

  return enqueued;
}
