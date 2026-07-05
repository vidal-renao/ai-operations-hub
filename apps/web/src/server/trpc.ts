import { initTRPC, TRPCError } from '@trpc/server';
import { hasPermission } from '@hub/core';
import type { TrpcContext } from './context.js';

const t = initTRPC.context<TrpcContext>().create();

export const router    = t.router;
export const middleware = t.middleware;

export const publicProcedure = t.procedure;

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
  );
}
