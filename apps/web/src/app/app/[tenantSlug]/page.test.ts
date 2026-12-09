import { beforeEach, describe, expect, it, vi } from 'vitest';
import TenantIndex from './page';

const mocks = vi.hoisted(() => ({
  requireTenantAccess: vi.fn(),
  getSessionStartPath: vi.fn(),
}));
vi.mock('./authorize', () => ({ requireTenantAccess: mocks.requireTenantAccess }));
vi.mock('@/lib/session-start-path', () => ({ getSessionStartPath: mocks.getSessionStartPath }));
vi.mock('next/navigation', () => ({
  redirect: (path: string) => { throw new Error(`redirect:${path}`); },
}));

const session = {
  actorId: 'user-id', tenantId: 'tenant-id', tenantSlug: 'hotel-a', permissions: ['crm.record.manage'],
};

beforeEach(() => {
  vi.resetAllMocks();
  mocks.requireTenantAccess.mockResolvedValue(session);
  mocks.getSessionStartPath.mockResolvedValue('/app/hotel-a/crm/contacts');
});

describe('Tenant root uses its authorized start screen', () => {
  it('opens CRM for a manager without dashboard permission', async () => {
    await expect(TenantIndex({ params: Promise.resolve({ tenantSlug: 'hotel-a' }) }))
      .rejects.toThrow('redirect:/app/hotel-a/crm/contacts');
    expect(mocks.requireTenantAccess).toHaveBeenCalledWith('hotel-a');
    expect(mocks.getSessionStartPath).toHaveBeenCalledWith(session);
  });

  it('shows permissions feedback when there are no accessible sections', async () => {
    mocks.getSessionStartPath.mockResolvedValue(null);
    await expect(TenantIndex({ params: Promise.resolve({ tenantSlug: 'hotel-a' }) }))
      .rejects.toThrow('redirect:/login?error=permissions');
  });

  it('authorizes the requested company before selecting any destination', async () => {
    mocks.requireTenantAccess.mockRejectedValue(new Error('redirect:/login'));
    await expect(TenantIndex({ params: Promise.resolve({ tenantSlug: 'other-company' }) }))
      .rejects.toThrow('redirect:/login');
    expect(mocks.requireTenantAccess).toHaveBeenCalledWith('other-company');
    expect(mocks.getSessionStartPath).not.toHaveBeenCalled();
  });
});
