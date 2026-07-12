import { getSession } from '@/lib/auth';

export interface TrpcContext {
  tenantSlug:      string;
  userPermissions: readonly string[];
  // actorId will be the authenticated user's ID once T-0105 (SSO) is done.
  actorId:         string;
}

/** Creates a tRPC context from a fetch Request.
 *  Reads x-tenant-slug from headers; authorization comes from the single `getSession()` seam.
 */
export function createContext(req: Request): TrpcContext {
  const tenantSlug = req.headers.get('x-tenant-slug') ?? '';
  const session = getSession({ tenantSlug });
  return {
    tenantSlug,
    userPermissions: session.permissions,
    actorId: session.actorId,
  };
}
