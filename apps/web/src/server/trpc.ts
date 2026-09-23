import { initTRPC, TRPCError } from '@trpc/server';
import { hasPermission } from '@hub/core';
import type { TrpcContext } from './context.js';

const t = initTRPC.context<TrpcContext>().create();

export const router = t.router;
export const middleware = t.middleware;
export const publicProcedure = t.procedure;

/**
 * Permission + tenant-selector guard.
 * The authenticated tenant is already membership-verified in createContext().
 * Any procedure input containing tenantSlug must match that verified context.
 */
export function permissionProcedure(required: string) {
  return t.procedure.use(
    middleware(async ({ ctx, next, getRawInput }) => {
      const raw = await getRawInput();
      if (typeof raw === 'object' && raw !== null && 'tenantSlug' in raw) {
        const requested = (raw as { tenantSlug?: unknown }).tenantSlug;
        if (typeof requested !== 'string' || requested !== ctx.tenantSlug) {
          throw new TRPCError({ code: 'FORBIDDEN', message: 'Tenant context mismatch' });
        }
      }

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
