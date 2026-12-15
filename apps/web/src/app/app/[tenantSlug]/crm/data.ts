import { notFound } from 'next/navigation';
import { TRPCError } from '@trpc/server';
import { requireTenantAccess } from '../authorize';
import { crmRouter } from '@/server/routers/crm';

export async function getCrmCaller(tenantSlug: string, permission = 'crm.record.view') {
  const session = await requireTenantAccess(tenantSlug, permission);
  const caller = crmRouter.createCaller({
    actorId: session.actorId,
    tenantSlug: session.tenantSlug,
    userPermissions: session.permissions,
  });
  return { session, caller };
}

export function parseCrmPage(value: string | string[] | undefined): number {
  if (Array.isArray(value)) notFound();
  const page = Number(value ?? '0');
  return page >= 0 && Number.isSafeInteger(page) && Number.isSafeInteger(page * 20) ? page : 0;
}

export function parseCrmQuery(value: string | string[] | undefined): string {
  if (value === undefined) return '';
  if (typeof value !== 'string' || value.length > 320) notFound();
  return value.trim();
}

/** Convert an unavailable CRM module to the route's standard not-found surface. */
export async function crmPageQuery<T>(query: () => Promise<T>): Promise<T> {
  try {
    return await query();
  } catch (error) {
    if (error instanceof TRPCError && error.code === 'NOT_FOUND') notFound();
    throw error;
  }
}

export function parseTaskCompleted(value: string | string[] | undefined): boolean | undefined {
  if (value === undefined || value === 'all') return undefined;
  if (value === 'pending') return false;
  if (value === 'completed') return true;
  notFound();
}
