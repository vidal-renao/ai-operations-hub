import { eq, and, desc, ne, sql } from 'drizzle-orm';
import type { HubDb } from '../client.js';
import { aiAgent, aiAgentRun } from '../schema/agent.js';
import type { AiAgent, NewAiAgent, AiAgentRun, NewAiAgentRun } from '../schema/agent.js';

// ── ai_agent ────────────────────────────────────────────────────────────────

/** Lists a tenant's agents (newest first). Archived agents are hidden unless asked. */
export async function listAgents(
  db: HubDb,
  tenantId: string,
  includeArchived = false,
): Promise<AiAgent[]> {
  const where = includeArchived
    ? eq(aiAgent.tenantId, tenantId)
    : and(eq(aiAgent.tenantId, tenantId), ne(aiAgent.status, 'archived'));
  return db.select().from(aiAgent).where(where).orderBy(desc(aiAgent.createdAt));
}

export async function getAgent(db: HubDb, tenantId: string, id: string): Promise<AiAgent | undefined> {
  const rows = await db.select().from(aiAgent)
    .where(and(eq(aiAgent.tenantId, tenantId), eq(aiAgent.id, id))).limit(1);
  return rows[0];
}

export async function createAgent(
  db: HubDb,
  values: Omit<NewAiAgent, 'id' | 'createdAt' | 'updatedAt'>,
): Promise<AiAgent> {
  const rows = await db.insert(aiAgent).values(values).returning();
  return rows[0]!;
}

/** Patches an agent and bumps updated_at. Returns the updated row. */
export async function updateAgent(
  db: HubDb,
  tenantId: string,
  id: string,
  patch: Partial<Omit<NewAiAgent, 'id' | 'tenantId' | 'createdAt' | 'updatedAt'>>,
): Promise<AiAgent> {
  const rows = await db
    .update(aiAgent)
    .set({ ...patch, updatedAt: new Date() })
    .where(and(eq(aiAgent.tenantId, tenantId), eq(aiAgent.id, id)))
    .returning();
  return rows[0]!;
}

/** Soft-delete: mark archived so it drops out of lists but history/runs survive. */
export async function archiveAgent(db: HubDb, tenantId: string, id: string): Promise<AiAgent> {
  return updateAgent(db, tenantId, id, { status: 'archived' });
}

// ── ai_agent_run ──────────────────────────────────────────────────────────────

export async function createAgentRun(
  db: HubDb,
  values: Omit<NewAiAgentRun, 'id' | 'createdAt'>,
): Promise<AiAgentRun> {
  const rows = await db.insert(aiAgentRun).values(values).returning();
  return rows[0]!;
}

export async function listAgentRuns(
  db: HubDb,
  tenantId: string,
  agentId: string,
  limit = 20,
): Promise<AiAgentRun[]> {
  return db
    .select()
    .from(aiAgentRun)
    .where(and(eq(aiAgentRun.tenantId, tenantId), eq(aiAgentRun.agentId, agentId)))
    .orderBy(desc(aiAgentRun.createdAt))
    .limit(limit);
}

export interface AgentRunStats {
  runs:          number;
  succeeded:     number;
  failed:        number;
  totalCostUsd:  number;
  totalTokens:   number;
}

/** Aggregate run stats for one agent (analytics widget). Filters by tenant explicitly. */
export async function getAgentRunStats(db: HubDb, tenantId: string, agentId: string): Promise<AgentRunStats> {
  const rows = await db.execute<{
    runs: string; succeeded: string; failed: string; total_cost: string; total_tokens: string;
  }>(sql`
    SELECT
      count(*)                                              AS runs,
      count(*) FILTER (WHERE status = 'succeeded')          AS succeeded,
      count(*) FILTER (WHERE status = 'failed')             AS failed,
      coalesce(sum(cost_usd), 0)                            AS total_cost,
      coalesce(sum(prompt_tokens + completion_tokens), 0)   AS total_tokens
    FROM hub.ai_agent_run
    WHERE tenant_id = ${tenantId}::uuid AND agent_id = ${agentId}::uuid
  `);
  const r = rows[0] ?? { runs: '0', succeeded: '0', failed: '0', total_cost: '0', total_tokens: '0' };
  return {
    runs:         Number(r.runs),
    succeeded:    Number(r.succeeded),
    failed:       Number(r.failed),
    totalCostUsd: Number(r.total_cost),
    totalTokens:  Number(r.total_tokens),
  };
}
