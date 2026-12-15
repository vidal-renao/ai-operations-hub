import { initTRPC, TRPCError } from '@trpc/server';
import { hasPermission } from '@hub/core';
import { TenantRowNotFoundError } from '@hub/db';
import type { TrpcContext } from './context.js';

const t = initTRPC.context<TrpcContext>().create();
export const mergeRouters = t.mergeRouters;

export const router    = t.router;
export const middleware = t.middleware;

export const publicProcedure = t.procedure;

/**
 * A by-id reference that does not resolve inside the caller's tenant is a 404, never a 500
 * (and never reveals whether the row exists in another tenant).
 */
const mapTenantNotFound = middleware(async ({ ctx, next }) => {
  const result = await next({ ctx });
  if (!result.ok && result.error.cause instanceof TenantRowNotFoundError) {
    throw new TRPCError({ code: 'NOT_FOUND', message: `${result.error.cause.entity} not found` });
  }
  return result;
});

/**
 * Checks a required permission (e.g. `itsm.ticket.view`).
 *
 * When the context carries `sessionFor` (the HTTP route in AUTH_MODE=entra), the tenant is NOT
 * taken from the client-chosen header or trusted from the input: the session is resolved for the
 * `tenantSlug` named in the input, a caller without membership there is rejected before the
 * handler runs, and user id + permissions come from that membership (T-1053 task 6, OQ-012).
 * Without `sessionFor` (demo mode, in-process callers that already hold a resolved session)
 * behaviour is unchanged.
 */
function permissionMiddleware(required: string) {
  return (
    middleware(async ({ ctx, next, getRawInput }) => {
      let effective = ctx;
      if (ctx.sessionFor) {
        const raw: unknown = await getRawInput();
        const slug = typeof raw === 'object' && raw !== null && 'tenantSlug' in raw && typeof raw.tenantSlug === 'string'
          ? raw.tenantSlug
          : '';
        const session = await ctx.sessionFor(slug);
        if (!session.authenticated) {
          throw new TRPCError({ code: 'UNAUTHORIZED', message: 'Authentication required' });
        }
        if (!session.member) {
          throw new TRPCError({ code: 'FORBIDDEN', message: 'No access to this tenant' });
        }
        effective = { ...ctx, tenantSlug: slug, userPermissions: session.permissions, actorId: session.actorId };
      }
      if (!hasPermission(effective.userPermissions, required)) {
        throw new TRPCError({
          code: 'FORBIDDEN',
          message: `Missing permission: ${required}`,
        });
      }
      return next({ ctx: effective });
    })
  );
}

export function permissionProcedure(required: string) {
  return t.procedure.use(permissionMiddleware(required)).use(mapTenantNotFound);
}

/**
 * `permissionProcedure` plus two checks for in-process and demo callers, used by the CRM and sector
 * routers (spec 0010-sector-crm, NFR-CRMSEC-01): an anonymous actor is rejected before any
 * permission or data access, and the tenant named in the input must be the one the context was
 * resolved for, so a forged `tenantSlug` cannot reach another tenant's rows. With `sessionFor`
 * (HTTP in AUTH_MODE=entra) the tenant already comes from the session, so only the base checks run.
 */
export function strictPermissionProcedure(required: string) {
  return t.procedure.use(
    middleware(async ({ ctx, next, getRawInput }) => {
      if (!ctx.actorId) {
        throw new TRPCError({ code: 'UNAUTHORIZED', message: 'Authentication required' });
      }
      const input: unknown = await getRawInput();
      // An HTTP demo context carries no tenant header (the browser client does not send one), so an empty
      // `ctx.tenantSlug` means "not bound to a tenant" and only a bound context is compared.
      if (
        !ctx.sessionFor && ctx.tenantSlug !== '' && input !== null && typeof input === 'object'
        && 'tenantSlug' in input && input.tenantSlug !== ctx.tenantSlug
      ) {
        throw new TRPCError({ code: 'FORBIDDEN', message: 'Tenant access denied' });
      }
      return next({ ctx });
    }),
  ).use(permissionMiddleware(required)).use(mapTenantNotFound);
}
