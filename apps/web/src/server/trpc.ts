import { initTRPC, TRPCError } from '@trpc/server';
import { hasPermission } from '@hub/core';
import { TenantRowNotFoundError } from '@hub/db';
import type { TrpcContext } from './context.js';
import { containsQueryText } from '../lib/public-error';

const t = initTRPC.context<TrpcContext>().create({
  /**
   * What a client may see of a failure. Unexpected errors (a 500 with a cause) and messages that
   * carry a database query are replaced; the stack, which repeats the message, is never sent.
   * Server-side logging happens before this, in the route's `onError`.
   */
  errorFormatter({ shape, error }) {
    const unexpected = error.code === 'INTERNAL_SERVER_ERROR' && error.cause !== undefined;
    return {
      ...shape,
      message: unexpected || containsQueryText(error.message) ? 'Internal server error' : shape.message,
      data: { ...shape.data, stack: undefined },
    };
  },
});

export const router    = t.router;
export const mergeRouters = t.mergeRouters;
export const middleware = t.middleware;

export const publicProcedure = t.procedure;

/** Hide the existence of rows outside the caller's tenant. */
const mapTenantNotFound = middleware(async ({ ctx, next }) => {
  const result = await next({ ctx });
  if (!result.ok && result.error.cause instanceof TenantRowNotFoundError) {
    throw new TRPCError({ code: 'NOT_FOUND', message: `${result.error.cause.entity} not found` });
  }
  return result;
});

/** Authenticates the caller and checks tenant scope before permission and data access. */
export function permissionProcedure(required: string) {
  return t.procedure.use(
    middleware(async ({ ctx, next, getRawInput }) => {
      if (!ctx.actorId) {
        throw new TRPCError({ code: 'UNAUTHORIZED', message: 'Authentication required' });
      }
      const input = await getRawInput();
      if (input !== null && typeof input === 'object' && 'tenantSlug' in input && input.tenantSlug !== ctx.tenantSlug) {
        throw new TRPCError({ code: 'FORBIDDEN', message: 'Tenant access denied' });
      }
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
