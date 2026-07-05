export interface TrpcContext {
  tenantSlug:      string;
  userPermissions: readonly string[];
  // actorId will be the authenticated user's ID once T-0105 (SSO) is done.
  actorId:         string;
}

/** Creates a tRPC context from a fetch Request.
 *  Reads x-tenant-slug from headers; falls back to demo owner permissions until SSO lands.
 */
export function createContext(req: Request): TrpcContext {
  const tenantSlug = req.headers.get('x-tenant-slug') ?? '';
  return {
    tenantSlug,
    userPermissions: ['*'],   // demo: owner until T-0105
    actorId: 'demo-user',
  };
}
