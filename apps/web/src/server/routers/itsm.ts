import { z } from 'zod';
import { TRPCError } from '@trpc/server';
import { withTenant, getOrganizationBySlug, listTickets, getTicket, createTicket, updateTicket, listComments, addComment, audit } from '@hub/db';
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
  assigneeId:  z.string().optional(),
  assetId:     z.string().uuid().optional(),
});

const UpdateTicketInput = TenantInput.extend({
  id:          z.string().uuid(),
  title:       z.string().min(1).max(255).optional(),
  description: z.string().max(10_000).optional(),
  status:      z.enum(['open', 'in_progress', 'resolved', 'closed']).optional(),
  priority:    z.enum(['low', 'medium', 'high', 'critical']).optional(),
  assigneeId:  z.string().optional(),
  assetId:     z.string().uuid().optional(),
});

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
        const ticket = await getTicket(db, tenantId, input.id);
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
        const ticket = await updateTicket(db, tenantId, input.id, patch);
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

  listComments: permissionProcedure('itsm.ticket.view')
    .input(TenantInput.extend({ ticketId: z.string().uuid() }))
    .query(async ({ input }) => {
      const tenantId = await resolveTenantId(input.tenantSlug);
      return withTenant(tenantId, (db) => listComments(db, tenantId, input.ticketId));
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
