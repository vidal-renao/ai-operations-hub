import { sql } from 'drizzle-orm';
import type { HubDb } from '../client.js';

export interface AiCostDay { day: string; calls: number; tokens: number; costUsd: number; }
export interface AiModelCost { model: string; calls: number; tokens: number; costUsd: number; }
export interface TenantAiObservability {
  days: AiCostDay[];
  models: AiModelCost[];
  totals: { calls: number; tokens: number; costUsd: number };
}

export async function getTenantAiObservability(db: HubDb, tenantId: string): Promise<TenantAiObservability> {
  const days = (await db.execute(sql`
    WITH calendar AS (
      SELECT generate_series(date_trunc('day', now()) - interval '29 days', date_trunc('day', now()), interval '1 day') AS day
    ),
    usage AS (
      SELECT date_trunc('day', created_at) AS day, count(*)::int AS calls,
             coalesce(sum(total_tokens), 0)::bigint AS tokens,
             coalesce(sum(estimated_cost_usd), 0)::double precision AS cost_usd
      FROM hub.ai_cost_ledger
      WHERE tenant_id = ${tenantId}::uuid
        AND created_at >= date_trunc('day', now()) - interval '29 days'
      GROUP BY 1
    )
    SELECT to_char(calendar.day, 'YYYY-MM-DD') AS day,
           coalesce(usage.calls, 0)::int AS calls,
           coalesce(usage.tokens, 0)::bigint AS tokens,
           coalesce(usage.cost_usd, 0)::double precision AS cost_usd
    FROM calendar LEFT JOIN usage USING (day)
    ORDER BY calendar.day
  `)) as Array<Record<string, unknown>>;

  const models = (await db.execute(sql`
    SELECT model, count(*)::int AS calls,
           coalesce(sum(total_tokens), 0)::bigint AS tokens,
           coalesce(sum(estimated_cost_usd), 0)::double precision AS cost_usd
    FROM hub.ai_cost_ledger
    WHERE tenant_id = ${tenantId}::uuid
      AND created_at >= date_trunc('day', now()) - interval '29 days'
    GROUP BY model
    ORDER BY cost_usd DESC, calls DESC
    LIMIT 10
  `)) as Array<Record<string, unknown>>;

  const mappedDays: AiCostDay[] = days.map((row) => ({
    day: String(row['day']), calls: Number(row['calls'] ?? 0), tokens: Number(row['tokens'] ?? 0), costUsd: Number(row['cost_usd'] ?? 0),
  }));
  const mappedModels: AiModelCost[] = models.map((row) => ({
    model: String(row['model'] ?? 'unknown'), calls: Number(row['calls'] ?? 0), tokens: Number(row['tokens'] ?? 0), costUsd: Number(row['cost_usd'] ?? 0),
  }));
  return {
    days: mappedDays,
    models: mappedModels,
    totals: mappedDays.reduce((acc, day) => ({ calls: acc.calls + day.calls, tokens: acc.tokens + day.tokens, costUsd: acc.costUsd + day.costUsd }), { calls: 0, tokens: 0, costUsd: 0 }),
  };
}
