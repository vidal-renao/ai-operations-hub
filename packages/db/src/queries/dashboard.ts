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
 * Every subquery hits an RLS-protected @tenant table and also filters by tenant_id
 * explicitly: the app's DB role has BYPASSRLS, so RLS alone does not scope these counts.
 */
export async function getDashboardMetrics(db: HubDb, tenantId: string): Promise<DashboardMetrics> {
  const rows = (await db.execute(sql`
    SELECT
      (SELECT count(*) FROM hub.itsm_ticket WHERE tenant_id = ${tenantId}::uuid AND status IN ('open','in_progress'))                       AS active_tickets,
      (SELECT count(*) FROM hub.itsm_ticket WHERE tenant_id = ${tenantId}::uuid)                                                            AS total_tickets,
      (SELECT coalesce(sum(estimated_cost_usd),0) FROM hub.ai_cost_ledger
         WHERE tenant_id = ${tenantId}::uuid AND created_at >= date_trunc('month', now()))                AS ai_spend_month,
      (SELECT count(*) FROM hub.ai_cost_ledger WHERE tenant_id = ${tenantId}::uuid AND created_at >= date_trunc('month', now()))            AS ai_calls_month,
      (SELECT count(*) FROM hub.workflow_run WHERE tenant_id = ${tenantId}::uuid)                                                           AS wf_total,
      (SELECT count(*) FROM hub.workflow_run WHERE tenant_id = ${tenantId}::uuid AND status = 'succeeded')                                  AS wf_succeeded,
      (SELECT count(*) FROM hub.workflow_run WHERE tenant_id = ${tenantId}::uuid AND status = 'failed')                                     AS wf_failed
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

export interface CrmPipelineMetrics {
  openDeals: number;
  wonDeals: number;
  /** Open (lead..negotiation) amount per currency. Currencies are never summed together. */
  openAmountByCurrency: Array<{ currency: string; amount: number }>;
  accounts: number;
  contacts: number;
}

/** CRM snapshot for the dashboard (FR-CRM-12). Filters by tenant explicitly (the app role bypasses RLS). */
export async function getCrmPipelineMetrics(db: HubDb, tenantId: string): Promise<CrmPipelineMetrics> {
  const rows = (await db.execute(sql`
    SELECT
      (SELECT count(*) FROM hub.crm_deal WHERE tenant_id = ${tenantId}::uuid AND stage NOT IN ('won','lost')) AS open_deals,
      (SELECT count(*) FROM hub.crm_deal WHERE tenant_id = ${tenantId}::uuid AND stage = 'won')               AS won_deals,
      (SELECT count(*) FROM hub.crm_account WHERE tenant_id = ${tenantId}::uuid)                              AS accounts,
      (SELECT count(*) FROM hub.crm_contact WHERE tenant_id = ${tenantId}::uuid)                              AS contacts
  `)) as Array<Record<string, unknown>>;
  const byCurrency = (await db.execute(sql`
    SELECT currency, coalesce(sum(amount), 0) AS amount
    FROM hub.crm_deal WHERE tenant_id = ${tenantId}::uuid AND stage NOT IN ('won','lost')
    GROUP BY currency ORDER BY currency
  `)) as Array<Record<string, unknown>>;
  const r = rows[0] ?? {};
  return {
    openDeals: Number(r['open_deals'] ?? 0),
    wonDeals: Number(r['won_deals'] ?? 0),
    accounts: Number(r['accounts'] ?? 0),
    contacts: Number(r['contacts'] ?? 0),
    openAmountByCurrency: byCurrency.map((x) => ({ currency: String(x['currency']), amount: Number(x['amount']) })),
  };
}

interface HotelArrival {
  id: string;
  title: string;
  checkIn: string;
  checkOut: string;
  status: 'pending' | 'confirmed';
}

export interface HotelDashboardMetrics {
  requests: number;
  pending: number;
  confirmed: number;
  rooms: number;
  arrivals: HotelArrival[];
}

/** Room counts and the next five dated arrivals for the current tenant. */
export async function getHotelDashboardMetrics(db: HubDb, tenantId: string): Promise<HotelDashboardMetrics> {
  const [snapshot] = await db.execute<{
    requests: string;
    pending: string;
    confirmed: string;
    rooms: string;
    arrivals: HotelArrival[];
  }>(sql`
    WITH counts AS (
      SELECT count(*) FILTER (WHERE status = 'request') AS requests,
             count(*) FILTER (WHERE status = 'pending' AND check_out > current_date) AS pending,
             count(*) FILTER (WHERE status = 'confirmed' AND check_out > current_date) AS confirmed
      FROM hub.hotel_reservation
      WHERE tenant_id = ${tenantId}::uuid
    ), next_arrivals AS (
      SELECT id, title, check_in::text AS "checkIn", check_out::text AS "checkOut", status
      FROM hub.hotel_reservation
      WHERE tenant_id = ${tenantId}::uuid AND status IN ('pending', 'confirmed') AND check_in >= current_date
      ORDER BY check_in, id
      LIMIT 5
    )
    SELECT counts.*,
           (SELECT count(*) FROM hub.hotel_room WHERE tenant_id = ${tenantId}::uuid) AS rooms,
           (SELECT coalesce(jsonb_agg(a ORDER BY a."checkIn", a.id), '[]'::jsonb) FROM next_arrivals a) AS arrivals
    FROM counts
  `);
  return {
    requests: Number(snapshot?.requests ?? 0),
    pending: Number(snapshot?.pending ?? 0),
    confirmed: Number(snapshot?.confirmed ?? 0),
    rooms: Number(snapshot?.rooms ?? 0),
    arrivals: snapshot?.arrivals ?? [],
  };
}
