import { TRPCError } from '@trpc/server';
import { hasPermission } from '@hub/core';
import {
  audit, createCrmDocumentLink, deleteCrmDocumentLink, getCrmAccount, getCrmContact, getCrmDeal, getCrmTask,
  getCrmLinkableDocument, getOrganizationBySlug, listCrmDocumentLinks, listCrmLinkableDocuments, withTenant,
} from '@hub/db';
import type { HubDb } from '@hub/db';
import { z } from 'zod';
import { strictPermissionProcedure, router } from '../trpc.js';

const TenantInput = z.object({ tenantSlug: z.string().min(1) });
const TargetInput = TenantInput.extend({
  targetType: z.enum(['account', 'contact', 'deal', 'task']),
  targetId: z.string().uuid(),
});
const PageInput = TargetInput.extend({
  limit: z.number().int().min(1).max(100).default(20),
  offset: z.number().int().min(0).default(0),
});
const AttachInput = TargetInput.extend({ documentId: z.string().uuid() });
const LinkOutput = z.object({
  id: z.string().uuid(), documentId: z.string().uuid(), filename: z.string(),
  mime: z.string(), status: z.string(), createdBy: z.string(),
  createdAt: z.date().transform((date) => date.toISOString()),
});
const AvailableInput = TenantInput.extend({
  query: z.string().trim().max(320).optional(),
  limit: z.number().int().min(1).max(100).default(20),
  offset: z.number().int().min(0).default(0),
});
const AvailableOutput = z.object({
  id: z.string().uuid(), filename: z.string(), mime: z.string(), status: z.string(),
  createdAt: z.date().transform((date) => date.toISOString()),
});

function requireDocumentView(permissions: readonly string[]): void {
  if (!hasPermission(permissions, 'docs.view')) {
    throw new TRPCError({ code: 'FORBIDDEN', message: 'Missing permission: docs.view' });
  }
}

async function resolveTenantId(tenantSlug: string): Promise<string> {
  const organization = await getOrganizationBySlug(tenantSlug);
  if (!organization?.activeModules.includes('crm') || !organization.activeModules.includes('documents')) {
    throw new TRPCError({ code: 'NOT_FOUND', message: 'CRM documents not available' });
  }
  return organization.id;
}

async function requireTarget(db: HubDb, tenantId: string, targetType: 'account' | 'contact' | 'deal' | 'task', targetId: string) {
  const target = targetType === 'account' ? await getCrmAccount(db, tenantId, targetId)
    : targetType === 'contact' ? await getCrmContact(db, tenantId, targetId)
      : targetType === 'deal' ? await getCrmDeal(db, tenantId, targetId)
        : await getCrmTask(db, tenantId, targetId);
  if (!target) throw new TRPCError({ code: 'NOT_FOUND', message: 'CRM record not found' });
}

export const crmDocumentRouter = router({
  available: strictPermissionProcedure('crm.record.view').input(AvailableInput).output(z.array(AvailableOutput))
    .query(async ({ input, ctx }) => {
      requireDocumentView(ctx.userPermissions);
      const tenantId = await resolveTenantId(input.tenantSlug);
      return withTenant(tenantId, (db) => listCrmLinkableDocuments(db, tenantId, input.query, input.limit, input.offset));
    }),

  list: strictPermissionProcedure('crm.record.view').input(PageInput).output(z.array(LinkOutput))
    .query(async ({ input, ctx }) => {
      requireDocumentView(ctx.userPermissions);
      const tenantId = await resolveTenantId(input.tenantSlug);
      return withTenant(tenantId, async (db) => {
        await requireTarget(db, tenantId, input.targetType, input.targetId);
        return listCrmDocumentLinks(db, tenantId, input.targetType, input.targetId, input.limit, input.offset);
      });
    }),

  attach: strictPermissionProcedure('crm.record.manage').input(AttachInput)
    .output(z.object({ id: z.string().uuid(), documentId: z.string().uuid() }))
    .mutation(async ({ input, ctx }) => {
      requireDocumentView(ctx.userPermissions);
      const tenantId = await resolveTenantId(input.tenantSlug);
      return withTenant(tenantId, async (db) => {
        await requireTarget(db, tenantId, input.targetType, input.targetId);
        if (!await getCrmLinkableDocument(db, tenantId, input.documentId)) {
          throw new TRPCError({ code: 'NOT_FOUND', message: 'Document not found' });
        }
        const { link, created } = await createCrmDocumentLink(db, {
          tenantId, documentId: input.documentId,
          accountId: input.targetType === 'account' ? input.targetId : null,
          contactId: input.targetType === 'contact' ? input.targetId : null,
          dealId: input.targetType === 'deal' ? input.targetId : null,
          taskId: input.targetType === 'task' ? input.targetId : null,
          createdBy: ctx.actorId,
        });
        if (created) {
          await audit(db, {
            tenantId, actorId: ctx.actorId, action: 'crm.document.attach',
            entityType: 'crm_document_link', entityId: link.id,
            payload: { documentId: link.documentId, targetType: input.targetType, targetId: input.targetId },
          });
        }
        return { id: link.id, documentId: link.documentId };
      });
    }),

  detach: strictPermissionProcedure('crm.record.manage')
    .input(TenantInput.extend({ id: z.string().uuid() }))
    .output(z.object({ id: z.string().uuid() }))
    .mutation(async ({ input, ctx }) => {
      requireDocumentView(ctx.userPermissions);
      const tenantId = await resolveTenantId(input.tenantSlug);
      return withTenant(tenantId, async (db) => {
        const link = await deleteCrmDocumentLink(db, tenantId, input.id);
        if (!link) throw new TRPCError({ code: 'NOT_FOUND', message: 'Document link not found' });
        await audit(db, {
          tenantId, actorId: ctx.actorId, action: 'crm.document.detach',
          entityType: 'crm_document_link', entityId: link.id,
          payload: {
            documentId: link.documentId,
            targetType: link.accountId ? 'account' : link.contactId ? 'contact' : link.dealId ? 'deal' : 'task',
            targetId: link.accountId ?? link.contactId ?? link.dealId ?? link.taskId,
          },
        });
        return { id: link.id };
      });
    }),
});
