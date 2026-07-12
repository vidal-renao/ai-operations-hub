import { sql } from 'drizzle-orm';
import type { HubDb } from '../client.js';

export interface DashboardMetrics {
  activeTickets: number;
  totalTickets: number;
  aiSpendMonthUsd: number;
  aiCallsMonth: number;
  workflowTotal: number;
  workflowSucceeded: number;
  workflowFailed: number;
}

/**
 * One-round-trip operational snapshot for the tenant dashboard (FR-IMP-06).
 * Every subquery hits an RLS-protected @tenant table; run inside withTenant so
 * `SET LOCAL app.tenant_id` scopes all counts to the current tenant.
 */
export async function getDashboardMetrics(db: HubDb): Promise<DashboardMetrics> {
  const rows = (await db.execute(sql`
    SELECT
      (SELECT count(*) FROM hub.itsm_ticket WHERE status IN ('open','in_progress'))                       AS active_tickets,
      (SELECT count(*) FROM hub.itsm_ticket)                                                              AS total_tickets,
      (SELECT coalesce(sum(estimated_cost_usd),0) FROM hub.ai_cost_ledger
         WHERE created_at >= date_trunc('month', now()))                                                  AS ai_spend_month,
      (SELECT count(*) FROM hub.ai_cost_ledger WHERE created_at >= date_trunc('month', now()))            AS ai_calls_month,
      (SELECT count(*) FROM hub.workflow_run)                                                             AS wf_total,
      (SELECT count(*) FROM hub.workflow_run WHERE status = 'succeeded')                                  AS wf_succeeded,
      (SELECT count(*) FROM hub.workflow_run WHERE status = 'failed')                                     AS wf_failed
  `)) as Array<Record<string, unknown>>;
  const r = rows[0] ?? {};
  return {
    activeTickets: Number(r['active_tickets'] ?? 0),
    totalTickets: Number(r['total_tickets'] ?? 0),
    aiSpendMonthUsd: Number(r['ai_spend_month'] ?? 0),
    aiCallsMonth: Number(r['ai_calls_month'] ?? 0),
    workflowTotal: Number(r['wf_total'] ?? 0),
    workflowSucceeded: Number(r['wf_succeeded'] ?? 0),
    workflowFailed: Number(r['wf_failed'] ?? 0),
  };
}
