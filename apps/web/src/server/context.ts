import { getSession } from '@/lib/auth';

export interface TrpcContext {
  tenantSlug:      string;
  userPermissions: readonly string[];
  // Empty for an unauthenticated request.
  actorId:         string;
}

/** Creates a tRPC context from a fetch Request.
 *  The requested tenant is validated by `getSession()`; identity and permissions
 *  are taken exclusively from its authenticated result.
 */
export async function createContext(req: Request): Promise<TrpcContext> {
  const requestedTenant = req.headers.get('x-tenant-slug') || undefined;
  const session = await getSession({ tenantSlug: requestedTenant });
  return {
    tenantSlug: session?.tenantSlug ?? '',
    userPermissions: session?.permissions ?? [],
    actorId: session?.actorId ?? '',
  };
}
