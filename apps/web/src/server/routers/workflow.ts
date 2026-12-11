import { z } from 'zod';
import { TRPCError } from '@trpc/server';
import {
  withTenant, getOrganizationBySlug, audit,
  listWorkflows, getWorkflow, createWorkflow, updateWorkflow,
  createWorkflowRun, getWorkflowRun, listWorkflowRuns,
} from '@hub/db';
import { validateGraph, referenceWorkflowGraph } from '@hub/workflow';
import { router, permissionProcedure } from '../trpc.js';
import { serializeWorkflowRun } from '@/lib/workflow/public-errors';

const TenantInput = z.object({ tenantSlug: z.string().min(1) });

async function resolveTenantId(slug: string): Promise<string> {
  const org = await getOrganizationBySlug(slug);
  if (!org) throw new TRPCError({ code: 'NOT_FOUND', message: `Tenant '${slug}' not found` });
  return org.id;
}

/** Parse+validate an incoming graph or throw BAD_REQUEST with the error list. */
function requireValidGraph(input: unknown): unknown {
  const result = validateGraph(input);
  if (!result.ok) {
    throw new TRPCError({
      code: 'BAD_REQUEST',
      message: `Invalid workflow graph: ${result.errors.join('; ')}`,
    });
  }
  return result.graph;
}

export const workflowRouter = router({

  list: permissionProcedure('ai.workflows.manage')
    .input(TenantInput)
    .query(async ({ input }) => {
      const tenantId = await resolveTenantId(input.tenantSlug);
      return withTenant(tenantId, (db) => listWorkflows(db, tenantId));
    }),

  get: permissionProcedure('ai.workflows.manage')
    .input(TenantInput.extend({ id: z.string().uuid() }))
    .query(async ({ input }) => {
      const tenantId = await resolveTenantId(input.tenantSlug);
      return withTenant(tenantId, async (db) => {
        const wf = await getWorkflow(db, tenantId, input.id);
        if (!wf) throw new TRPCError({ code: 'NOT_FOUND', message: 'Workflow not found' });
        return wf;
      });
    }),

  create: permissionProcedure('ai.workflows.manage')
    .input(TenantInput.extend({
      name: z.string().min(1).max(255),
      description: z.string().max(2000).optional(),
      graph: z.unknown(),
    }))
    .mutation(async ({ input, ctx }) => {
      const tenantId = await resolveTenantId(input.tenantSlug);
      const graph = requireValidGraph(input.graph);
      return withTenant(tenantId, async (db) => {
        const wf = await createWorkflow(db, {
          tenantId,
          name: input.name,
          description: input.description ?? null,
          status: 'draft',
          graph,
        });
        await audit(db, {
          tenantId,
          actorId: ctx.actorId,
          action: 'workflow.create',
          entityType: 'workflow',
          entityId: wf.id,
          payload: { name: wf.name },
        });
        return wf;
      });
    }),

  /** Builder saves — SAME graph JSON the engine executes (gate M5 condition 1). */
  update: permissionProcedure('ai.workflows.manage')
    .input(TenantInput.extend({
      id: z.string().uuid(),
      name: z.string().min(1).max(255).optional(),
      description: z.string().max(2000).optional(),
      status: z.enum(['draft', 'active', 'archived']).optional(),
      graph: z.unknown().optional(),
    }))
    .mutation(async ({ input, ctx }) => {
      const tenantId = await resolveTenantId(input.tenantSlug);
      const patch: Record<string, unknown> = {};
      if (input.name !== undefined) patch['name'] = input.name;
      if (input.description !== undefined) patch['description'] = input.description;
      if (input.status !== undefined) patch['status'] = input.status;
      if (input.graph !== undefined) patch['graph'] = requireValidGraph(input.graph);
      return withTenant(tenantId, async (db) => {
        const wf = await updateWorkflow(db, tenantId, input.id, patch);
        await audit(db, {
          tenantId,
          actorId: ctx.actorId,
          action: 'workflow.update',
          entityType: 'workflow',
          entityId: wf.id,
          payload: { fields: Object.keys(patch) },
        });
        return wf;
      });
    }),

  /** Installs the T-0505 reference workflow (Email→OCR→Classify→Ticket→Assign→Respond→Notify). */
  installReference: permissionProcedure('ai.workflows.manage')
    .input(TenantInput)
    .mutation(async ({ input, ctx }) => {
      const tenantId = await resolveTenantId(input.tenantSlug);
      return withTenant(tenantId, async (db) => {
        const wf = await createWorkflow(db, {
          tenantId,
          name: 'Email → Ticket (reference)',
          description: 'Inbound email: OCR attachment, classify, create ticket, assign if incident, auto-respond, notify.',
          status: 'active',
          graph: referenceWorkflowGraph,
        });
        await audit(db, {
          tenantId,
          actorId: ctx.actorId,
          action: 'workflow.create',
          entityType: 'workflow',
          entityId: wf.id,
          payload: { name: wf.name, reference: true },
        });
        return wf;
      });
    }),

  /** Creates a run row (status queued) — pg_cron will claim it for execution. */
  run: permissionProcedure('ai.action.execute')
    .input(TenantInput.extend({
      id: z.string().uuid(),
      trigger: z.record(z.string(), z.unknown()).default({}),
    }))
    .mutation(async ({ input, ctx }) => {
      const tenantId = await resolveTenantId(input.tenantSlug);

      return withTenant(tenantId, async (db) => {
        const wf = await getWorkflow(db, tenantId, input.id);
        if (!wf) throw new TRPCError({ code: 'NOT_FOUND', message: 'Workflow not found' });
        // Refuse to enqueue a graph the engine would reject anyway.
        requireValidGraph(wf.graph);
        const created = await createWorkflowRun(db, {
          tenantId,
          workflowId: wf.id,
          status: 'queued',
          triggerPayload: input.trigger,
          steps: [],
        });
        await audit(db, {
          tenantId,
          actorId: ctx.actorId,
          action: 'workflow.run.enqueue',
          entityType: 'workflow_run',
          entityId: created.id,
          payload: { workflowId: wf.id },
        });
        return serializeWorkflowRun(created);
      });
    }),

  getRun: permissionProcedure('ai.workflows.manage')
    .input(TenantInput.extend({ runId: z.string().uuid() }))
    .query(async ({ input }) => {
      const tenantId = await resolveTenantId(input.tenantSlug);
      return withTenant(tenantId, async (db) => {
        const run = await getWorkflowRun(db, tenantId, input.runId);
        if (!run) throw new TRPCError({ code: 'NOT_FOUND', message: 'Run not found' });
        return serializeWorkflowRun(run);
      });
    }),

  listRuns: permissionProcedure('ai.workflows.manage')
    .input(TenantInput.extend({ workflowId: z.string().uuid() }))
    .query(async ({ input }) => {
      const tenantId = await resolveTenantId(input.tenantSlug);
      return withTenant(tenantId, async (db) => {
        const runs = await listWorkflowRuns(db, tenantId, input.workflowId);
        return runs.map(serializeWorkflowRun);
      });
    }),
});

export type WorkflowRouter = typeof workflowRouter;
