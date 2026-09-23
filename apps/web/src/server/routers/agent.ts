import { z } from 'zod';
import { TRPCError } from '@trpc/server';
import {
  withTenant, getOrganizationBySlug, audit,
  listAgents, getAgent, createAgent, updateAgent, archiveAgent,
  createAgentRun, listAgentRuns, getAgentRunStats,
  writeCostEntry, getDailyTokenUsage, retrieveContext, isTenantAiEnabled,
} from '@hub/db';
import { complete, embed } from '@hub/ai';
import type { AiUsage } from '@hub/ai';
import type { HubDb } from '@hub/db';
import { router, permissionProcedure } from '../trpc.js';
import { allowedTools, buildAgentSystemPrompt, AgentToolsSchema } from '@/lib/agent/runtime';
import { resolveGrounding } from '@/lib/agent/grounding';
import { embedBreaker } from '@/lib/workflow/llm-guard';

const TenantInput = z.object({ tenantSlug: z.string().min(1) });

/** Tokens/day per tenant before agent runs are throttled (shared budget with copilot, T-0402). */
const DAILY_TOKEN_LIMIT = 100_000;

/** API-valid model ids (must exist in @hub/ai pricing map). */
const ModelEnum = z.enum([
  'claude-haiku-4-5-20251001',
  'claude-sonnet-4-6',
  'claude-opus-4-8',
]);

const AgentWriteFields = {
  name:        z.string().min(1).max(255),
  specialty:   z.string().max(255).optional(),
  objective:   z.string().max(2000).optional(),
  model:       ModelEnum.optional(),
  systemPrompt: z.string().max(8000).optional(),
  tools:       AgentToolsSchema,
  permissions: z.array(z.string().min(1)).max(64).default([]),
  channels:    z.array(z.string().min(1)).max(16).default([]),
};

async function resolveTenantId(slug: string): Promise<string> {
  const org = await getOrganizationBySlug(slug);
  if (!org) throw new TRPCError({ code: 'NOT_FOUND', message: `Tenant '${slug}' not found` });
  return org.id;
}

/** Ledger entry for a grounding embed call (B.4 — tag `agent:<id>:embed`, same tx as the run). */
async function writeEmbedCost(db: HubDb, tenantId: string, agentId: string, usage: AiUsage): Promise<void> {
  await writeCostEntry(db, {
    tenantId, agentId, model: usage.model,
    promptTokens: usage.promptTokens, completionTokens: usage.completionTokens,
    totalTokens: usage.totalTokens, estimatedCostUsd: usage.estimatedCostUsd,
    costTag: `agent:${agentId}:embed`,
  });
}

export const agentRouter = router({

  list: permissionProcedure('ai.agents.manage')
    .input(TenantInput.extend({ includeArchived: z.boolean().default(false) }))
    .query(async ({ input }) => {
      const tenantId = await resolveTenantId(input.tenantSlug);
      return withTenant(tenantId, (db) => listAgents(db, tenantId, input.includeArchived));
    }),

  get: permissionProcedure('ai.agents.manage')
    .input(TenantInput.extend({ id: z.string().uuid() }))
    .query(async ({ input }) => {
      const tenantId = await resolveTenantId(input.tenantSlug);
      return withTenant(tenantId, async (db) => {
        const agent = await getAgent(db, input.id);
        if (!agent) throw new TRPCError({ code: 'NOT_FOUND', message: 'Agent not found' });
        return agent;
      });
    }),

  create: permissionProcedure('ai.agents.manage')
    .input(TenantInput.extend(AgentWriteFields))
    .mutation(async ({ input, ctx }) => {
      const tenantId = await resolveTenantId(input.tenantSlug);
      return withTenant(tenantId, async (db) => {
        const agent = await createAgent(db, {
          tenantId,
          name:         input.name,
          specialty:    input.specialty ?? null,
          objective:    input.objective ?? null,
          ...(input.model ? { model: input.model } : {}),
          systemPrompt: input.systemPrompt ?? null,
          tools:        input.tools,
          permissions:  input.permissions,
          channels:     input.channels,
          status:       'draft',
        });
        await audit(db, {
          tenantId, actorId: ctx.actorId,
          action: 'agent.create', entityType: 'ai_agent', entityId: agent.id,
          payload: { name: agent.name },
        });
        return agent;
      });
    }),

  update: permissionProcedure('ai.agents.manage')
    .input(TenantInput.extend({
      id: z.string().uuid(),
      ...AgentWriteFields,
      status: z.enum(['draft', 'active', 'archived']).optional(),
    }))
    .mutation(async ({ input, ctx }) => {
      const tenantId = await resolveTenantId(input.tenantSlug);
      return withTenant(tenantId, async (db) => {
        const existing = await getAgent(db, input.id);
        if (!existing) throw new TRPCError({ code: 'NOT_FOUND', message: 'Agent not found' });
        const agent = await updateAgent(db, input.id, {
          name:         input.name,
          specialty:    input.specialty ?? null,
          objective:    input.objective ?? null,
          ...(input.model ? { model: input.model } : {}),
          systemPrompt: input.systemPrompt ?? null,
          tools:        input.tools,
          permissions:  input.permissions,
          channels:     input.channels,
          ...(input.status ? { status: input.status } : {}),
        });
        await audit(db, {
          tenantId, actorId: ctx.actorId,
          action: 'agent.update', entityType: 'ai_agent', entityId: agent.id,
          payload: { name: agent.name },
        });
        return agent;
      });
    }),

  archive: permissionProcedure('ai.agents.manage')
    .input(TenantInput.extend({ id: z.string().uuid() }))
    .mutation(async ({ input, ctx }) => {
      const tenantId = await resolveTenantId(input.tenantSlug);
      return withTenant(tenantId, async (db) => {
        const existing = await getAgent(db, input.id);
        if (!existing) throw new TRPCError({ code: 'NOT_FOUND', message: 'Agent not found' });
        const agent = await archiveAgent(db, input.id);
        await audit(db, {
          tenantId, actorId: ctx.actorId,
          action: 'agent.archive', entityType: 'ai_agent', entityId: agent.id,
          payload: { name: agent.name },
        });
        return agent;
      });
    }),

  /**
   * Runs the agent once (test panel). Grounded completion honoring the permission ceiling.
   * RAG retrieval is skipped while embeddings are a stub (truth over illusion). Every run is
   * persisted (succeeded/failed) + cost-ledgered + audited in one tx.
   */
  test: permissionProcedure('ai.action.execute')
    .input(TenantInput.extend({ id: z.string().uuid(), input: z.string().min(1).max(4000) }))
    .output(z.object({
      runId:        z.string(),
      output:       z.string(),
      allowedTools: z.array(z.string()),
      usage: z.object({
        model: z.string(), promptTokens: z.number(),
        completionTokens: z.number(), totalTokens: z.number(), estimatedCostUsd: z.number(),
      }),
    }))
    .mutation(async ({ input, ctx }) => {
      const tenantId = await resolveTenantId(input.tenantSlug);

      const enabled = await withTenant(tenantId, (db) => isTenantAiEnabled(db, tenantId));
      if (!enabled) {
        throw new TRPCError({ code: 'PRECONDITION_FAILED', message: 'AI features are disabled for this organization.' });
      }

      const daily = await withTenant(tenantId, (db) => getDailyTokenUsage(db, tenantId));
      if (daily >= DAILY_TOKEN_LIMIT) {
        throw new TRPCError({
          code: 'TOO_MANY_REQUESTS',
          message: `Daily AI token limit (${DAILY_TOKEN_LIMIT.toLocaleString()}) reached for this tenant.`,
        });
      }

      const agent = await withTenant(tenantId, async (db) => {
        const a = await getAgent(db, input.id);
        if (!a) throw new TRPCError({ code: 'NOT_FOUND', message: 'Agent not found' });
        return a;
      });

      // Permission ceiling (caller ∩ agent) — the security contract.
      const declared = AgentToolsSchema.parse(agent.tools);
      const tools = allowedTools(declared, ctx.userPermissions, agent.permissions);
      const toolNames = tools.map((t) => t.name);

      const steps: Array<Record<string, unknown>> = [];

      // RAG grounding — real Voyage embeddings when configured (ADR-005). Degradation contract
      // (B.3): stub, provider failure, or open breaker → skip grounding, never fail the run.
      // resolveGrounding never throws; embedBreaker = M5 CircuitBreaker (embeddings domain).
      // M6b: 'document' chunks are gated by the read_documents tool (caller ∩ agent —
      // deny by default): without it, document content never reaches the prompt.
      const canReadDocuments = toolNames.includes('read_documents');
      const grounding = await resolveGrounding({
        embed: () => embed({
          tenantId, agentId: agent.id, costTag: `agent:${agent.id}:embed`,
          input: input.input, inputType: 'query',
        }),
        retrieve: async (vector) => {
          const rows = await withTenant(tenantId, (db) =>
            retrieveContext(db, tenantId, vector, 5, canReadDocuments ? [] : ['document']),
          );
          return rows.map((r) => r.content);
        },
        breaker: embedBreaker,
      });
      const { contextChunks, embedUsage } = grounding;
      steps.push(grounding.step);

      const system = buildAgentSystemPrompt(agent, toolNames, contextChunks);

      // AI call outside any tx (HTTP). Failure is recorded as a failed run for analytics.
      let output: string;
      let usage;
      try {
        const res = await complete({
          tenantId, agentId: agent.id, costTag: `agent:${agent.id}:test`,
          model: agent.model, system, messages: [{ role: 'user', content: input.input }],
        });
        output = res.text;
        usage = res.usage;
        steps.push({ step: 'complete', model: usage.model, tools: toolNames });
      } catch (err) {
        await withTenant(tenantId, async (db) => {
          await createAgentRun(db, {
            tenantId, agentId: agent.id, input: input.input, output: null,
            status: 'failed', steps: [...steps, { step: 'complete', error: err instanceof Error ? err.message : 'error' }],
          });
          // The embed call succeeded and cost real tokens even though the LLM failed — track it.
          if (embedUsage) await writeEmbedCost(db, tenantId, agent.id, embedUsage);
        });
        throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: 'Agent run failed' });
      }

      const run = await withTenant(tenantId, async (db) => {
        const r = await createAgentRun(db, {
          tenantId, agentId: agent.id, input: input.input, output,
          status: 'succeeded', steps,
          promptTokens: usage.promptTokens, completionTokens: usage.completionTokens,
          costUsd: usage.estimatedCostUsd,
        });
        await audit(db, {
          tenantId, actorId: ctx.actorId,
          action: 'agent.test', entityType: 'ai_agent', entityId: agent.id,
          payload: { runId: r.id, totalTokens: usage.totalTokens, tools: toolNames },
        });
        await writeCostEntry(db, {
          tenantId, agentId: agent.id, model: usage.model,
          promptTokens: usage.promptTokens, completionTokens: usage.completionTokens,
          totalTokens: usage.totalTokens, estimatedCostUsd: usage.estimatedCostUsd,
          costTag: `agent:${agent.id}:test`,
        });
        if (embedUsage) await writeEmbedCost(db, tenantId, agent.id, embedUsage);
        return r;
      });

      return { runId: run.id, output, allowedTools: toolNames, usage };
    }),

  listRuns: permissionProcedure('ai.agents.manage')
    .input(TenantInput.extend({ id: z.string().uuid(), limit: z.number().min(1).max(100).default(20) }))
    .query(async ({ input }) => {
      const tenantId = await resolveTenantId(input.tenantSlug);
      return withTenant(tenantId, (db) => listAgentRuns(db, input.id, input.limit));
    }),

  stats: permissionProcedure('ai.agents.manage')
    .input(TenantInput.extend({ id: z.string().uuid() }))
    .query(async ({ input }) => {
      const tenantId = await resolveTenantId(input.tenantSlug);
      return withTenant(tenantId, (db) => getAgentRunStats(db, input.id));
    }),
});

export type AgentRouter = typeof agentRouter;
