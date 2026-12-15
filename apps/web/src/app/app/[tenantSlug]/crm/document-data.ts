import { hasPermission } from '@hub/core';
import { TRPCError } from '@trpc/server';
import type { TenantAccess as Session } from '../authorize';
import { crmDocumentRouter } from '@/server/routers/crm-document';
import { parseCrmPage, parseCrmQuery } from './data';

export interface CrmDocumentSearch {
  documentsPage?: string | string[];
  documentPage?: string | string[];
  documentQuery?: string | string[];
  documentError?: string | string[];
}

const PAGE_SIZE = 20;

export async function getCrmDocuments(session: Session, targetType: 'account' | 'contact' | 'deal' | 'task', targetId: string, search: CrmDocumentSearch) {
  if (!hasPermission(session.permissions, 'crm.record.view') || !hasPermission(session.permissions, 'docs.view')) return null;
  const linkedPage = parseCrmPage(search.documentsPage);
  const availablePage = parseCrmPage(search.documentPage);
  const query = parseCrmQuery(search.documentQuery);
  const canManage = hasPermission(session.permissions, 'crm.record.manage');
  const caller = crmDocumentRouter.createCaller({
    actorId: session.actorId, tenantSlug: session.tenantSlug, userPermissions: session.permissions,
  });
  try {
    const linked = await caller.list({ tenantSlug: session.tenantSlug, targetType, targetId, limit: PAGE_SIZE + 1, offset: linkedPage * PAGE_SIZE });
    const available = canManage ? await caller.available({
      tenantSlug: session.tenantSlug, ...(query ? { query } : {}), limit: PAGE_SIZE + 1, offset: availablePage * PAGE_SIZE,
    }) : [];
    return {
      tenantSlug: session.tenantSlug, targetType, targetId, canManage, query, linkedPage, availablePage,
      linked: linked.slice(0, PAGE_SIZE), linkedHasNext: linked.length > PAGE_SIZE,
      available: available.slice(0, PAGE_SIZE), availableHasNext: available.length > PAGE_SIZE,
      error: typeof search.documentError === 'string' ? search.documentError : undefined,
    };
  } catch (error) {
    if (error instanceof TRPCError && error.code === 'NOT_FOUND') return null;
    throw error;
  }
}
