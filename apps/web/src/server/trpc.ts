import { initTRPC, TRPCError } from '@trpc/server';
import { hasPermission } from '@hub/core';
import { TenantRowNotFoundError } from '@hub/db';
import type { TrpcContext } from './context.js';

const t = initTRPC.context<TrpcContext>().create();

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

/** Checks a required itsm.* permission against the current user's permission set. */
export function permissionProcedure(required: string) {
  return t.procedure.use(
    middleware(({ ctx, next }) => {
      if (!hasPermission(ctx.userPermissions, required)) {
        throw new TRPCError({
          code: 'FORBIDDEN',
          message: `Missing permission: ${required}`,
        });
      }
      return next({ ctx });
    }),
  ).use(mapTenantNotFound);
}
