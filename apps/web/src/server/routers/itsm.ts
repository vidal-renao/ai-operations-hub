import { z } from 'zod';
import { TRPCError } from '@trpc/server';
import {
  withTenant, getOrganizationBySlug, listTickets, getTicket, createTicket, updateTicket,
  listAssets, createAsset, updateAsset, listComments, addComment, audit,
} from '@hub/db';
import { router, permissionProcedure } from '../trpc.js';

// ── shared input schemas ──────────────────────────────────────────────────────

const TenantInput = z.object({ tenantSlug: z.string().min(1) });

const TicketFiltersInput = TenantInput.extend({
  status:   z.enum(['open', 'in_progress', 'resolved', 'closed']).optional(),
  priority: z.enum(['low', 'medium', 'high', 'critical']).optional(),
});

const CreateTicketInput = TenantInput.extend({
  title:       z.string().min(1).max(255),
  description: z.string().max(10_000).optional(),
  priority:    z.enum(['low', 'medium', 'high', 'critical']).default('medium'),
  assigneeId:  z.string().max(255).optional(),
  assetId:     z.string().uuid().optional(),
  slaDueAt:    z.string().datetime().optional(),
  clientId:    z.string().max(255).optional(),
  source:      z.enum(['portal', 'email', 'api', 'workflow']).default('portal'),
});

const UpdateTicketInput = TenantInput.extend({
  id:          z.string().uuid(),
  title:       z.string().min(1).max(255).optional(),
  description: z.string().max(10_000).optional(),
  status:      z.enum(['open', 'in_progress', 'resolved', 'closed']).optional(),
  priority:    z.enum(['low', 'medium', 'high', 'critical']).optional(),
  assigneeId:  z.string().max(255).nullable().optional(),
  assetId:     z.string().uuid().nullable().optional(),
  slaDueAt:    z.string().datetime().nullable().optional(),
  clientId:    z.string().max(255).nullable().optional(),
  source:      z.enum(['portal', 'email', 'api', 'workflow']).optional(),
});

const AssetFields = {
  name:         z.string().trim().min(1).max(255),
  type:         z.string().trim().min(1).max(80),
  serialNumber: z.string().trim().max(255).nullable().optional(),
  status:       z.enum(['active', 'inactive', 'maintenance', 'retired']),
  assignedTo:   z.string().trim().max(255).nullable().optional(),
  clientId:     z.string().trim().max(255).nullable().optional(),
  attributes:   z.record(z.unknown()),
};

const CreateAssetInput = TenantInput.extend(AssetFields);
const UpdateAssetInput = TenantInput.extend({ id: z.string().uuid(), ...AssetFields });

const AddCommentInput = TenantInput.extend({
  ticketId: z.string().uuid(),
  body:     z.string().min(1).max(10_000),
});

// ── helper ───────────────────────────────────────────────────────────────────

async function resolveTenantId(slug: string): Promise<string> {
  const org = await getOrganizationBySlug(slug);
  if (!org) throw new TRPCError({ code: 'NOT_FOUND', message: `Tenant '${slug}' not found` });
  return org.id;
}

// ── router ───────────────────────────────────────────────────────────────────

export const itsmRouter = router({

  listTickets: permissionProcedure('itsm.ticket.view')
    .input(TicketFiltersInput)
    .query(async ({ input }) => {
      const tenantId = await resolveTenantId(input.tenantSlug);
      const filters: { status?: string | undefined; priority?: string | undefined } = {};
      if (input.status)   filters['status']   = input.status;
      if (input.priority) filters['priority'] = input.priority;
      return withTenant(tenantId, (db) => listTickets(db, tenantId, filters));
    }),

  getTicket: permissionProcedure('itsm.ticket.view')
    .input(TenantInput.extend({ id: z.string().uuid() }))
    .query(async ({ input }) => {
      const tenantId = await resolveTenantId(input.tenantSlug);
      return withTenant(tenantId, async (db) => {
        const ticket = await getTicket(db, input.id);
        if (!ticket) throw new TRPCError({ code: 'NOT_FOUND', message: 'Ticket not found' });
        return ticket;
      });
    }),

  createTicket: permissionProcedure('itsm.ticket.create')
    .input(CreateTicketInput)
    .mutation(async ({ input, ctx }) => {
      const tenantId = await resolveTenantId(input.tenantSlug);
      return withTenant(tenantId, async (db) => {
        const ticket = await createTicket(db, {
          tenantId,
          title:       input.title,
          description: input.description ?? null,
          status:      'open',
          priority:    input.priority,
          assigneeId:  input.assigneeId ?? null,
          assetId:     input.assetId ?? null,
          slaDueAt:    input.slaDueAt ? new Date(input.slaDueAt) : null,
          clientId:    input.clientId ?? null,
          source:      input.source,
          createdBy:   ctx.actorId,
        });
        await audit(db, {
          tenantId,
          actorId:    ctx.actorId,
          action:     'itsm.ticket.create',
          entityType: 'itsm_ticket',
          entityId:   ticket.id,
          payload:    { title: ticket.title, priority: ticket.priority },
        });
        return ticket;
      });
    }),

  updateTicket: permissionProcedure('itsm.ticket.edit')
    .input(UpdateTicketInput)
    .mutation(async ({ input, ctx }) => {
      const tenantId = await resolveTenantId(input.tenantSlug);
      return withTenant(tenantId, async (db) => {
        const patch: Record<string, unknown> = {};
        if (input.title       !== undefined) patch['title']       = input.title;
        if (input.description !== undefined) patch['description'] = input.description;
        if (input.status      !== undefined) patch['status']      = input.status;
        if (input.priority    !== undefined) patch['priority']    = input.priority;
        if (input.assigneeId  !== undefined) patch['assigneeId']  = input.assigneeId;
        if (input.assetId     !== undefined) patch['assetId']     = input.assetId;
        if (input.slaDueAt    !== undefined) patch['slaDueAt']    = input.slaDueAt ? new Date(input.slaDueAt) : null;
        if (input.clientId    !== undefined) patch['clientId']    = input.clientId;
        if (input.source      !== undefined) patch['source']      = input.source;
        const ticket = await updateTicket(db, input.id, patch);
        await audit(db, {
          tenantId,
          actorId:    ctx.actorId,
          action:     'itsm.ticket.edit',
          entityType: 'itsm_ticket',
          entityId:   ticket.id,
          payload:    { status: ticket.status, priority: ticket.priority },
        });
        return ticket;
      });
    }),

  listAssets: permissionProcedure('itsm.asset.manage')
    .input(TenantInput)
    .query(async ({ input }) => {
      const tenantId = await resolveTenantId(input.tenantSlug);
      return withTenant(tenantId, (db) => listAssets(db, tenantId));
    }),

  createAsset: permissionProcedure('itsm.asset.manage')
    .input(CreateAssetInput)
    .mutation(async ({ input, ctx }) => {
      const tenantId = await resolveTenantId(input.tenantSlug);
      return withTenant(tenantId, async (db) => {
        const asset = await createAsset(db, {
          tenantId,
          name: input.name,
          type: input.type,
          serialNumber: input.serialNumber ?? null,
          status: input.status,
          assignedTo: input.assignedTo ?? null,
          clientId: input.clientId ?? null,
          attributes: input.attributes,
        });
        await audit(db, {
          tenantId,
          actorId: ctx.actorId,
          action: 'itsm.asset.create',
          entityType: 'itsm_asset',
          entityId: asset.id,
          payload: { name: asset.name, type: asset.type },
        });
        return asset;
      });
    }),

  updateAsset: permissionProcedure('itsm.asset.manage')
    .input(UpdateAssetInput)
    .mutation(async ({ input, ctx }) => {
      const tenantId = await resolveTenantId(input.tenantSlug);
      return withTenant(tenantId, async (db) => {
        const asset = await updateAsset(db, input.id, {
          name: input.name,
          type: input.type,
          serialNumber: input.serialNumber ?? null,
          status: input.status,
          assignedTo: input.assignedTo ?? null,
          clientId: input.clientId ?? null,
          attributes: input.attributes,
        });
        await audit(db, {
          tenantId,
          actorId: ctx.actorId,
          action: 'itsm.asset.update',
          entityType: 'itsm_asset',
          entityId: asset.id,
          payload: { fields: ['name', 'type', 'serialNumber', 'status', 'assignedTo', 'clientId', 'attributes'] },
        });
        return asset;
      });
    }),

  listComments: permissionProcedure('itsm.ticket.view')
    .input(TenantInput.extend({ ticketId: z.string().uuid() }))
    .query(async ({ input }) => {
      const tenantId = await resolveTenantId(input.tenantSlug);
      return withTenant(tenantId, (db) => listComments(db, input.ticketId));
    }),

  addComment: permissionProcedure('itsm.comment.create')
    .input(AddCommentInput)
    .mutation(async ({ input, ctx }) => {
      const tenantId = await resolveTenantId(input.tenantSlug);
      return withTenant(tenantId, async (db) => {
        const comment = await addComment(db, {
          tenantId,
          ticketId: input.ticketId,
          authorId: ctx.actorId,
          body:     input.body,
        });
        await audit(db, {
          tenantId,
          actorId:    ctx.actorId,
          action:     'itsm.comment.create',
          entityType: 'itsm_comment',
          entityId:   comment.id,
          payload:    { ticketId: input.ticketId },
        });
        return comment;
      });
    }),
});

export type ItsmRouter = typeof itsmRouter;
