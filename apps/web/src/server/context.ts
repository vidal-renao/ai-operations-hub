import { getSession } from '@/lib/auth';
import { demoSession, parseAuthMode } from '@/lib/auth-session';
import type { Session } from '@/lib/auth-session';

export interface TrpcContext {
  tenantSlug:      string;
  userPermissions: readonly string[];
  /** The authenticated user's id in AUTH_MODE=entra; `demo-user` in demo mode. */
  actorId:         string;
  /**
   * Set by the HTTP route in AUTH_MODE=entra. `permissionProcedure` then resolves the session for
   * the tenant named in the procedure input instead of trusting `tenantSlug`/`userPermissions`.
   */
  sessionFor?:     (tenantSlug: string) => Promise<Session>;
}

/** Creates a tRPC context from a fetch Request.
 *  AUTH_MODE=demo (default): unchanged — the demo owner behind the access gate.
 *  AUTH_MODE=entra: nothing is granted here; authorization is resolved per procedure (see `sessionFor`).
 */
export function createContext(req: Request): TrpcContext {
  const tenantSlug = req.headers.get('x-tenant-slug') ?? '';
  if (parseAuthMode(process.env['AUTH_MODE']) === 'entra') {
    return {
      tenantSlug,
      userPermissions: [],
      actorId: 'anonymous',
      sessionFor: (slug) => getSession({ tenantSlug: slug, request: req }),
    };
  }
  const session = demoSession(tenantSlug);
  return { tenantSlug, userPermissions: session.permissions, actorId: session.actorId };
}
