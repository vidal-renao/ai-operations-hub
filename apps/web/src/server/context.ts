import { TRPCError } from '@trpc/server';
import { getSession } from '@/lib/auth';

export interface TrpcContext {
  tenantSlug: string;
  tenantId: string;
  userPermissions: readonly string[];
  actorId: string;
  traceId: string;
}

/**
 * Creates authenticated tRPC context.
 * x-tenant-slug is only a requested workspace selector; getSession proves membership server-side.
 */
export async function createContext(req: Request): Promise<TrpcContext> {
  const tenantSlug = req.headers.get('x-tenant-slug')?.trim() ?? '';
  const traceId = req.headers.get('x-trace-id')?.trim() || 'missing-trace-context';
  if (!tenantSlug) {
    throw new TRPCError({ code: 'BAD_REQUEST', message: 'Tenant context is required' });
  }

  const session = await getSession({ tenantSlug });
  if (!session) {
    throw new TRPCError({ code: 'UNAUTHORIZED', message: 'Authentication required' });
  }
  if (!session.tenantAuthorized || !session.tenantId) {
    throw new TRPCError({ code: 'FORBIDDEN', message: 'No membership for this organization' });
  }

  return {
    tenantSlug,
    tenantId: session.tenantId,
    userPermissions: session.permissions,
    actorId: session.actorId,
    traceId,
  };
}
