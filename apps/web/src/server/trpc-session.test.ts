import { describe, expect, it, vi } from 'vitest';
import { TRPCError } from '@trpc/server';
import { z } from 'zod';
import { permissionProcedure, router } from './trpc.js';
import type { TrpcContext } from './context.js';
import type { Session } from '../lib/auth-session.js';

const memberOfA: Session = { actorId: 'user-a', permissions: ['x.y'], tenantSlug: 'tenant-a', authenticated: true, member: true };

const probe = router({
  read: permissionProcedure('x.y')
    .input(z.object({ tenantSlug: z.string() }))
    .query(({ ctx }) => ({ actor: ctx.actorId, perms: [...ctx.userPermissions], tenant: ctx.tenantSlug })),
});

function bound(sessionFor: (slug: string) => Promise<Session>): ReturnType<typeof probe.createCaller> {
  const ctx: TrpcContext = { tenantSlug: '', userPermissions: [], actorId: 'unresolved', sessionFor };
  return probe.createCaller(ctx);
}

const code = async (p: Promise<unknown>): Promise<string> => {
  const e = await p.catch((err: unknown) => err);
  return e instanceof TRPCError ? e.code : 'NO_ERROR';
};

describe('permissionProcedure — session-bound tenant (T-1053 task 6, closes OQ-012)', () => {
  it('resolves the session for the tenant named in the INPUT and uses its user and permissions', async () => {
    const sessionFor = vi.fn(async () => memberOfA);
    const out = await bound(sessionFor).read({ tenantSlug: 'tenant-a' });
    expect(sessionFor).toHaveBeenCalledWith('tenant-a');
    expect(out).toEqual({ actor: 'user-a', perms: ['x.y'], tenant: 'tenant-a' });
  });

  it('CROSS-TENANT: member of A naming tenant B → FORBIDDEN before the handler runs', async () => {
    const sessionFor = async (slug: string): Promise<Session> => ({ ...memberOfA, tenantSlug: slug, permissions: [], member: false });
    expect(await code(bound(sessionFor).read({ tenantSlug: 'tenant-b' }))).toBe('FORBIDDEN');
  });

  it('unauthenticated → UNAUTHORIZED', async () => {
    const sessionFor = async (slug: string): Promise<Session> => ({ actorId: 'anonymous', permissions: [], tenantSlug: slug, authenticated: false, member: false });
    expect(await code(bound(sessionFor).read({ tenantSlug: 'tenant-a' }))).toBe('UNAUTHORIZED');
  });

  it('member without the required permission → FORBIDDEN', async () => {
    const sessionFor = async (): Promise<Session> => ({ ...memberOfA, permissions: ['other.perm'] });
    expect(await code(bound(sessionFor).read({ tenantSlug: 'tenant-a' }))).toBe('FORBIDDEN');
  });

  it('a client-supplied context tenant or permissions are ignored when sessionFor is present', async () => {
    const ctx: TrpcContext = { tenantSlug: 'tenant-b', userPermissions: ['*'], actorId: 'spoof', sessionFor: async () => ({ ...memberOfA, permissions: [], member: false }) };
    expect(await code(probe.createCaller(ctx).read({ tenantSlug: 'tenant-b' }))).toBe('FORBIDDEN');
  });

  it('without sessionFor (demo mode, in-process callers) behaviour is unchanged', async () => {
    const ctx: TrpcContext = { tenantSlug: 't', userPermissions: ['x.y'], actorId: 'demo-user' };
    expect(await probe.createCaller(ctx).read({ tenantSlug: 'anything' })).toEqual({ actor: 'demo-user', perms: ['x.y'], tenant: 't' });
  });
});
