import { notFound } from 'next/navigation';
import { TRPCError } from '@trpc/server';
import { requireTenantAccess } from '../authorize';
import { realEstateCrmRouter } from '@/server/routers/real-estate-crm';

export async function getRealEstateCaller(tenantSlug: string, permission = 'crm.record.view') {
  const session = await requireTenantAccess(tenantSlug, permission);
  const caller = realEstateCrmRouter.createCaller({
    actorId: session.actorId,
    tenantSlug: session.tenantSlug,
    userPermissions: session.permissions,
  });
  return { session, caller };
}

export function parseRealEstatePage(value: string | string[] | undefined): number {
  if (Array.isArray(value)) notFound();
  const page = Number(value ?? '0');
  return page >= 0 && Number.isSafeInteger(page) && Number.isSafeInteger(page * 20) ? page : 0;
}

export function parseRealEstateQuery(value: string | string[] | undefined): string {
  if (value === undefined) return '';
  if (typeof value !== 'string' || value.length > 320) notFound();
  return value.trim();
}

export async function realEstatePageQuery<T>(query: () => Promise<T>): Promise<T> {
  try {
    return await query();
  } catch (error) {
    if (error instanceof TRPCError && error.code === 'NOT_FOUND') notFound();
    throw error;
  }
}
