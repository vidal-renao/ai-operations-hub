import {
  withTenant, createTicket, updateTicket, addComment, audit,
  writeCostEntry, getDailyTokenUsage,
} from '@hub/db';
import { complete, extract } from '@hub/ai';
import { interpolate, interpolateParams, resolvePath } from '@hub/workflow';
import type { ActionNode, AiNode, NotifyNode, EngineHandlers, RunContext, StepRecord } from '@hub/workflow';

const DAILY_TOKEN_LIMIT = 100_000; // per tenant, matches Copilot (NFR-COST-01)
const WORKFLOW_ACTOR = 'workflow-engine';

export interface HandlerDeps {
  tenantId: string;
  workflowId: string;
  runId: string;
  /** Persist a step record into workflow_run.steps — injected by the processor. */
  persistStep: (step: StepRecord) => Promise<void>;
}

function requireString(params: Record<string, unknown>, key: string): string {
  const value = params[key];
  if (typeof value !== 'string' || value.length === 0) {
    throw new Error(`action param '${key}' must be a non-empty string`);
  }
  return value;
}

// ── action handlers ───────────────────────────────────────────────────────────

async function runAction(node: ActionNode, ctx: RunContext, deps: HandlerDeps): Promise<unknown> {
  const params = interpolateParams(ctx, node.config.params);

  switch (node.config.action) {
    case 'ocr.extract': {
      // Stub until M6 T-0605 (real OCR pipeline). Passes attachment text through
      // so the downstream classify/create steps exercise the real data flow.
      const source = typeof params['source'] === 'string' ? params['source'] : '';
      return { text: source, engine: 'stub-passthrough' };
    }

    case 'itsm.create_ticket': {
      const title = requireString(params, 'title');
      const description = typeof params['description'] === 'string' ? params['description'] : null;
      const priority = typeof params['priority'] === 'string' ? params['priority'] : 'medium';
      return withTenant(deps.tenantId, async (db) => {
        const ticket = await createTicket(db, {
          tenantId: deps.tenantId,
          title,
          description,
          status: 'open',
          priority,
          assigneeId: null,
          assetId: null,
          createdBy: WORKFLOW_ACTOR,
        });
        await audit(db, {
          tenantId: deps.tenantId,
          actorId: WORKFLOW_ACTOR,
          action: 'workflow.itsm.create_ticket',
          entityType: 'itsm_ticket',
          entityId: ticket.id,
          payload: { workflowId: deps.workflowId, runId: deps.runId, nodeId: node.id, title },
        });
        return ticket;
      });
    }

    case 'itsm.assign_ticket': {
      const ticketIdPath = requireString(node.config.params as Record<string, unknown>, 'ticketIdPath');
      const assigneeId = requireString(params, 'assigneeId');
      const ticketId = resolvePath(ctx, ticketIdPath);
      if (typeof ticketId !== 'string') {
        throw new Error(`assign_ticket: '${ticketIdPath}' did not resolve to a ticket id`);
      }
      return withTenant(deps.tenantId, async (db) => {
        const ticket = await updateTicket(db, ticketId, { assigneeId, status: 'in_progress' });
        await audit(db, {
          tenantId: deps.tenantId,
          actorId: WORKFLOW_ACTOR,
          action: 'workflow.itsm.assign_ticket',
          entityType: 'itsm_ticket',
          entityId: ticket.id,
          payload: { workflowId: deps.workflowId, runId: deps.runId, nodeId: node.id, assigneeId },
        });
        return ticket;
      });
    }

    case 'email.respond': {
      // Simulated send until outbound email infra exists (M7 connectors).
      // The response is still audited so the run is fully traceable.
      const to = requireString(params, 'to');
      const body = requireString(params, 'body');
      await withTenant(deps.tenantId, (db) =>
        audit(db, {
          tenantId: deps.tenantId,
          actorId: WORKFLOW_ACTOR,
          action: 'workflow.email.respond',
          entityType: 'workflow_run',
          entityId: deps.runId,
          payload: { workflowId: deps.workflowId, nodeId: node.id, to, bodyLength: body.length },
        }),
      );
      return { to, sent: true, transport: 'simulated' };
    }
  }
}

// ── ai handler ────────────────────────────────────────────────────────────────

async function runAi(node: AiNode, ctx: RunContext, deps: HandlerDeps): Promise<unknown> {
  const usedToday = await withTenant(deps.tenantId, (db) => getDailyTokenUsage(db, deps.tenantId));
  if (usedToday >= DAILY_TOKEN_LIMIT) {
    throw new Error(`tenant daily AI token limit reached (${usedToday}/${DAILY_TOKEN_LIMIT})`);
  }

  const prompt = interpolate(ctx, node.config.prompt);
  const messages = [{ role: 'user' as const, content: prompt }];
  const costTag = `workflow:${deps.workflowId}:${node.id}`;
  const meta = { tenantId: deps.tenantId, agentId: 'workflow', costTag } as const;

  let output: unknown;
  let usage;

  switch (node.config.task) {
    case 'classify': {
      const labels = node.config.labels ?? [];
      if (labels.length === 0) throw new Error(`ai node '${node.id}': classify requires labels`);
      const result = await extract({
        ...meta,
        messages,
        schema: {
          properties: { label: { type: 'string', enum: labels } },
          required: ['label'],
        },
      });
      usage = result.usage;
      const data = result.data as { label?: unknown } | null;
      const label = typeof data?.label === 'string' && labels.includes(data.label) ? data.label : labels[0];
      output = { label };
      break;
    }
    case 'extract': {
      if (!node.config.schema) throw new Error(`ai node '${node.id}': extract requires a schema`);
      const result = await extract({ ...meta, messages, schema: node.config.schema });
      usage = result.usage;
      output = result.data;
      break;
    }
    case 'complete': {
      const result = await complete({
        ...meta,
        messages,
        ...(node.config.model !== undefined ? { model: node.config.model } : {}),
      });
      usage = result.usage;
      output = { text: result.text };
      break;
    }
  }

  // Every AI call lands in the cost ledger (NFR-COST-01).
  await withTenant(deps.tenantId, (db) =>
    writeCostEntry(db, {
      tenantId: deps.tenantId,
      agentId: 'workflow',
      model: usage.model,
      promptTokens: usage.promptTokens,
      completionTokens: usage.completionTokens,
      totalTokens: usage.totalTokens,
      estimatedCostUsd: usage.estimatedCostUsd,
      costTag,
    }),
  );

  return output;
}

// ── notify handler ────────────────────────────────────────────────────────────

async function runNotify(node: NotifyNode, ctx: RunContext, deps: HandlerDeps): Promise<unknown> {
  const message = interpolate(ctx, node.config.message);

  switch (node.config.channel) {
    case 'log': {
      console.log(`[notify] tenant=${deps.tenantId} run=${deps.runId} node=${node.id}: ${message}`);
      return { channel: 'log', message };
    }
    case 'ticket_comment': {
      if (!node.config.ticketIdPath) {
        throw new Error(`notify node '${node.id}': ticket_comment requires ticketIdPath`);
      }
      const ticketId = resolvePath(ctx, node.config.ticketIdPath);
      if (typeof ticketId !== 'string') {
        throw new Error(`notify: '${node.config.ticketIdPath}' did not resolve to a ticket id`);
      }
      return withTenant(deps.tenantId, async (db) => {
        const comment = await addComment(db, {
          tenantId: deps.tenantId,
          ticketId,
          authorId: WORKFLOW_ACTOR,
          body: message,
        });
        await audit(db, {
          tenantId: deps.tenantId,
          actorId: WORKFLOW_ACTOR,
          action: 'workflow.notify.ticket_comment',
          entityType: 'itsm_comment',
          entityId: comment.id,
          payload: { workflowId: deps.workflowId, runId: deps.runId, nodeId: node.id },
        });
        return { channel: 'ticket_comment', commentId: comment.id };
      });
    }
  }
}

// ── factory ───────────────────────────────────────────────────────────────────

export function buildHandlers(deps: HandlerDeps): EngineHandlers {
  return {
    action: (node, ctx) => runAction(node, ctx, deps),
    ai:     (node, ctx) => runAi(node, ctx, deps),
    notify: (node, ctx) => runNotify(node, ctx, deps),
    onStep: (step) => deps.persistStep(step),
  };
}
