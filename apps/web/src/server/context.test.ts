import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createContext } from './context';

const mocks = vi.hoisted(() => ({ getSession: vi.fn() }));
vi.mock('@/lib/auth', () => ({ getSession: mocks.getSession }));

beforeEach(() => vi.resetAllMocks());

describe('EARS-SEC-002 — tRPC context from the validated session', () => {
  it('returns an anonymous context for a missing or invalid session', async () => {
    mocks.getSession.mockResolvedValue(null);
    const context = await createContext(new Request('https://hub.example/api/trpc', {
      headers: { 'x-tenant-slug': 'other-tenant' },
    }));
    expect(context).toEqual({ tenantSlug: '', actorId: '', userPermissions: [] });
    expect(mocks.getSession).toHaveBeenCalledWith({ tenantSlug: 'other-tenant' });
  });

  it('uses the authenticated session tenant instead of treating the header as authority', async () => {
    mocks.getSession.mockResolvedValue({
      actorId: 'user-a', tenantId: 'tenant-a-id', tenantSlug: 'tenant-a', permissions: ['docs.view'],
    });
    const context = await createContext(new Request('https://hub.example/api/trpc', {
      headers: { 'x-tenant-slug': 'tenant-b' },
    }));
    expect(context).toEqual({ tenantSlug: 'tenant-a', actorId: 'user-a', userPermissions: ['docs.view'] });
  });

  it('lets the auth seam resolve its default tenant when no header is provided', async () => {
    mocks.getSession.mockResolvedValue({
      actorId: 'user-a', tenantId: 'tenant-a-id', tenantSlug: 'tenant-a', permissions: [],
    });
    const context = await createContext(new Request('https://hub.example/api/trpc'));
    expect(mocks.getSession).toHaveBeenCalledWith({ tenantSlug: undefined });
    expect(context.tenantSlug).toBe('tenant-a');
  });
});
