import {
  withTenant, createTicket, updateTicket, addComment, audit,
  writeCostEntry, getDailyTokenUsage, isTenantAiEnabled,
} from '@hub/db';
import { complete, extract } from '@hub/ai';
import { interpolate, interpolateParams, resolvePath } from '@hub/workflow';
import type { ActionNode, AiNode, NotifyNode, EngineHandlers, RunContext, StepRecord } from '@hub/workflow';
import { llmBreaker, withTimeout, llmTimeoutMs } from './llm-guard';
import { runnerLog } from './log';
import { processDocument } from '../documents/process';
import { sendWorkflowEmail } from '../email/resend';

/** All @hub/ai calls flow through the breaker + timeout (fail fast, never hang the tick). */
function guardedLlm<T>(label: string, call: () => Promise<T>): Promise<T> {
  return llmBreaker.exec(() => withTimeout(call(), llmTimeoutMs(), label));
}

const DAILY_TOKEN_LIMIT = 100_000; // per tenant, matches Copilot (NFR-COST-01)
const WORKFLOW_ACTOR = 'workflow-engine';

export interface HandlerDeps {
  tenantId: string;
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

async function requireTenantAiEnabled(tenantId: string): Promise<void> {
  const enabled = await withTenant(tenantId, (db) => isTenantAiEnabled(db, tenantId));
  if (!enabled) throw new Error('ai_disabled: AI features are disabled for this organization');
}

// ── action handlers ───────────────────────────────────────────────────────────

async function runAction(node: ActionNode, ctx: RunContext, deps: HandlerDeps): Promise<unknown> {
  const params = interpolateParams(ctx, node.config.params);

  switch (node.config.action) {
    case 'ocr.extract': {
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
          slaDueAt: null,
          clientId: null,
          source: 'workflow',
          createdBy: WORKFLOW_ACTOR,
        });
        await audit(db, {
          tenantId: deps.tenantId,
          actorId: WORKFLOW_ACTOR,
          action: 'workflow.itsm.create_ticket',
          entityType: 'itsm_ticket',
          entityId: ticket.id,
          payload: { runId: deps.runId, nodeId: node.id, title },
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
          payload: { runId: deps.runId, nodeId: node.id, assigneeId },
        });
        return ticket;
      });
    }

    case 'doc.process': {
      await requireTenantAiEnabled(deps.tenantId);
      // M6b Document Intelligence (ADR-004): extract + chunk + index one document.
      // processDocument owns status transitions, costs and audits; the M5 guard is
      // injected here so extraction shares the workflow LLM breaker + timeout.
      const documentId = requireString(params, 'documentId');
      return processDocument(deps.tenantId, documentId, { guard: guardedLlm });
    }

    case 'email.respond': {
      const to = requireString(params, 'to');
      const body = requireString(params, 'body');
      const subject =
        typeof params['subject'] === 'string' && params['subject'].trim()
          ? params['subject'].trim()
          : 'AI Operations Hub notification';

      const delivered = await sendWorkflowEmail({
        to,
        subject,
        text: body,
        idempotencyKey: `workflow/${deps.runId}/${node.id}`,
      });

      await withTenant(deps.tenantId, (db) =>
        audit(db, {
          tenantId: deps.tenantId,
          actorId: WORKFLOW_ACTOR,
          action: 'workflow.email.respond',
          entityType: 'workflow_run',
          entityId: deps.runId,
          payload: {
            runId: deps.runId,
            nodeId: node.id,
            to,
            bodyLength: body.length,
            transport: delivered.transport,
            providerMessageId: delivered.messageId,
          },
        }),
      );
      return {
        to,
        sent: true,
        transport: delivered.transport,
        providerMessageId: delivered.messageId,
      };
    }
  }
}

// ── ai handler ────────────────────────────────────────────────────────────────

async function runAi(node: AiNode, ctx: RunContext, deps: HandlerDeps): Promise<unknown> {
  await requireTenantAiEnabled(deps.tenantId);
  const usedToday = await withTenant(deps.tenantId, (db) => getDailyTokenUsage(db, deps.tenantId));
  if (usedToday >= DAILY_TOKEN_LIMIT) {
    throw new Error(`tenant daily AI token limit reached (${usedToday}/${DAILY_TOKEN_LIMIT})`);
  }

  const prompt = interpolate(ctx, node.config.prompt);
  const messages = [{ role: 'user' as const, content: prompt }];
  const costTag = `workflow:${node.id}`;
  const meta = { tenantId: deps.tenantId, agentId: 'workflow', costTag } as const;

  let output: unknown;
  let usage;

  switch (node.config.task) {
    case 'classify': {
      const labels = node.config.labels ?? [];
      if (labels.length === 0) throw new Error(`ai node '${node.id}': classify requires labels`);
      const result = await guardedLlm(`classify:${node.id}`, () =>
        extract({
          ...meta,
          messages,
          schema: {
            properties: { label: { type: 'string', enum: labels } },
            required: ['label'],
          },
        }),
      );
      usage = result.usage;
      const data = result.data as { label?: unknown } | null;
      const label = typeof data?.label === 'string' && labels.includes(data.label) ? data.label : labels[0];
      output = { label };
      break;
    }
    case 'extract': {
      const extractSchema = node.config.schema;
      if (!extractSchema) throw new Error(`ai node '${node.id}': extract requires a schema`);
      const result = await guardedLlm(`extract:${node.id}`, () =>
        extract({ ...meta, messages, schema: extractSchema }),
      );
      usage = result.usage;
      output = result.data;
      break;
    }
    case 'complete': {
      const result = await guardedLlm(`complete:${node.id}`, () =>
        complete({
          ...meta,
          messages,
          ...(node.config.model !== undefined ? { model: node.config.model } : {}),
        }),
      );
      usage = result.usage;
      output = { text: result.text };
      break;
    }
  }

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
      runnerLog('info', 'notify', { runId: deps.runId, tenantId: deps.tenantId, stepId: node.id });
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
          payload: { runId: deps.runId, nodeId: node.id },
        });
        return { channel: 'ticket_comment', commentId: comment.id };
      });
    }
  }
}

// ── factory ───────────────────────────────────────────────────────────────────

export function buildHandlers(tenantId: string, runId: string, persistStep: (step: StepRecord) => Promise<void>): EngineHandlers {
  const deps: HandlerDeps = { tenantId, runId, persistStep };
  return {
    action: (node, ctx) => runAction(node, ctx, deps),
    ai: (node, ctx) => runAi(node, ctx, deps),
    notify: (node, ctx) => runNotify(node, ctx, deps),
    onStep: (step) => deps.persistStep(step),
  };
}
