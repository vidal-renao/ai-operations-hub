import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getSessionStartPath } from './session-start-path';
import type { Session } from './auth';

const mocks = vi.hoisted(() => ({ getOrganizationBySlug: vi.fn() }));
vi.mock('@hub/db', () => ({ getOrganizationBySlug: mocks.getOrganizationBySlug }));

const session: Session = {
  actorId: 'user-id', tenantId: 'tenant-id', tenantSlug: 'hotel-a', permissions: [],
};

beforeEach(() => {
  vi.resetAllMocks();
  mocks.getOrganizationBySlug.mockResolvedValue({ id: 'tenant-id', activeModules: ['crm', 'itsm', 'documents'] });
});

describe('Session start screen from permission-filtered navigation', () => {
  it.each([['*'], ['platform.dashboard.view']])('preserves the dashboard for permissions %j', async (permission) => {
    await expect(getSessionStartPath({ ...session, permissions: [permission] }))
      .resolves.toBe('/app/hotel-a/dashboard');
    expect(mocks.getOrganizationBySlug).not.toHaveBeenCalled();
  });

  it('opens CRM for a manager who lacks dashboard permission', async () => {
    await expect(getSessionStartPath({ ...session, permissions: ['crm.record.manage'] }))
      .resolves.toBe('/app/hotel-a/crm/contacts');
    expect(mocks.getOrganizationBySlug).toHaveBeenCalledWith('hotel-a');
  });

  it('opens the first permitted active module for a client portal user', async () => {
    await expect(getSessionStartPath({ ...session, permissions: ['itsm.ticket.view', 'docs.view'] }))
      .resolves.toBe('/app/hotel-a/itsm/tickets');
  });

  it('returns no destination for an empty role', async () => {
    await expect(getSessionStartPath(session)).resolves.toBeNull();
  });

  it('does not choose a module the company has not activated', async () => {
    mocks.getOrganizationBySlug.mockResolvedValue({ id: 'tenant-id', activeModules: ['itsm'] });
    await expect(getSessionStartPath({ ...session, permissions: ['crm.record.manage'] })).resolves.toBeNull();
  });

  it('returns no destination when the organization was removed', async () => {
    mocks.getOrganizationBySlug.mockResolvedValue(null);
    await expect(getSessionStartPath({ ...session, permissions: ['crm.record.view'] })).resolves.toBeNull();
  });

  it('does not derive navigation from a different company', async () => {
    mocks.getOrganizationBySlug.mockResolvedValue({ id: 'other-tenant', activeModules: ['crm'] });
    await expect(getSessionStartPath({ ...session, permissions: ['crm.record.view'] })).resolves.toBeNull();
  });
});
