import { beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { permissionProcedure, router } from './trpc';
import type { TrpcContext } from './context';

const query = vi.fn();
const testRouter = router({
  tenantData: permissionProcedure('docs.view')
    .input(z.object({ tenantSlug: z.string().min(1) }))
    .query(({ input }) => query(input.tenantSlug)),
  allowedTypes: permissionProcedure('docs.view').query(() => ['application/pdf']),
});

const signedContext: TrpcContext = {
  actorId: 'user-a', tenantSlug: 'tenant-a', userPermissions: ['docs.view'],
};

beforeEach(() => vi.resetAllMocks());

describe('EARS-SEC-002 — tRPC authorization before data access', () => {
  it('rejects anonymous requests even if their context claims permissions', async () => {
    const caller = testRouter.createCaller({ ...signedContext, actorId: '', userPermissions: ['*'] });
    await expect(caller.tenantData({ tenantSlug: 'tenant-a' })).rejects.toMatchObject({ code: 'UNAUTHORIZED' });
    expect(query).not.toHaveBeenCalled();
  });

  it('rejects a tenant selected in input that differs from the authenticated tenant', async () => {
    const caller = testRouter.createCaller({ ...signedContext, userPermissions: ['*'] });
    await expect(caller.tenantData({ tenantSlug: 'tenant-b' })).rejects.toMatchObject({ code: 'FORBIDDEN' });
    expect(query).not.toHaveBeenCalled();
  });

  it('rejects missing permissions before data access', async () => {
    const caller = testRouter.createCaller({ ...signedContext, userPermissions: [] });
    await expect(caller.tenantData({ tenantSlug: 'tenant-a' })).rejects.toMatchObject({ code: 'FORBIDDEN' });
    expect(query).not.toHaveBeenCalled();
  });

  it('allows the requested operation within the authorized tenant', async () => {
    query.mockResolvedValue(['document-a']);
    const caller = testRouter.createCaller(signedContext);
    await expect(caller.tenantData({ tenantSlug: 'tenant-a' })).resolves.toEqual(['document-a']);
    expect(query).toHaveBeenCalledWith('tenant-a');
  });

  it('preserves permission-protected procedures that have no tenant input', async () => {
    const caller = testRouter.createCaller(signedContext);
    await expect(caller.allowedTypes()).resolves.toEqual(['application/pdf']);
  });
});
