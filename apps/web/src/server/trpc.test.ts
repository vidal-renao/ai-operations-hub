import { describe, expect, it } from 'vitest';
import { TRPCError } from '@trpc/server';
import { TenantRowNotFoundError } from '@hub/db';
import { permissionProcedure, router } from './trpc.js';

const testRouter = router({
  missing: permissionProcedure('x.y').query(() => {
    throw new TenantRowNotFoundError('ticket');
  }),
  boom: permissionProcedure('x.y').query(() => {
    throw new Error('internal detail');
  }),
});

const caller = testRouter.createCaller({ tenantSlug: 't', userPermissions: ['x.y'], actorId: 'a' } as never);

describe('permissionProcedure error mapping', () => {
  it('maps TenantRowNotFoundError to NOT_FOUND (not 500)', async () => {
    const err = await caller.missing().catch((e: unknown) => e);
    expect(err).toBeInstanceOf(TRPCError);
    expect((err as TRPCError).code).toBe('NOT_FOUND');
    expect((err as TRPCError).message).toBe('ticket not found');
  });

  it('leaves other errors as INTERNAL_SERVER_ERROR', async () => {
    const err = await caller.boom().catch((e: unknown) => e);
    expect((err as TRPCError).code).toBe('INTERNAL_SERVER_ERROR');
  });

  it('still denies without the permission', async () => {
    const denied = testRouter.createCaller({ tenantSlug: 't', userPermissions: [], actorId: 'a' } as never);
    const err = await denied.missing().catch((e: unknown) => e);
    expect((err as TRPCError).code).toBe('FORBIDDEN');
  });
});
