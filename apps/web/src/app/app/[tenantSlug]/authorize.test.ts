import { beforeEach, describe, expect, it, vi } from 'vitest';
import { requireTenantAccess } from './authorize';
import DashboardPage from './dashboard/page';
import TicketDetailPage from './itsm/tickets/[ticketId]/page';

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  getOrganizationBySlug: vi.fn(),
  withTenant: vi.fn(),
  getTicket: vi.fn(),
  listComments: vi.fn(),
}));
vi.mock('@/lib/auth', () => ({ getSession: mocks.getSession }));
vi.mock('next/navigation', () => ({
  redirect: (path: string) => { throw new Error(`redirect:${path}`); },
  notFound: () => { throw new Error('not-found'); },
}));
vi.mock('@hub/db', () => ({
  getOrganizationBySlug: mocks.getOrganizationBySlug,
  withTenant: mocks.withTenant,
  getDashboardMetrics: vi.fn(),
  listAuditLog: vi.fn(),
  getTicket: mocks.getTicket,
  listComments: mocks.listComments,
}));
vi.mock('@/lib/i18n', () => ({ getTranslations: async () => (key: string) => key }));

const session = {
  actorId: 'user-id', tenantId: 'tenant-id', tenantSlug: 'novatech-msp', permissions: ['*'],
};

beforeEach(() => {
  vi.resetAllMocks();
  mocks.getSession.mockResolvedValue(session);
});

describe('SSR tenant authorization', () => {
  it('returns the verified session when tenant and permission match', async () => {
    await expect(requireTenantAccess('novatech-msp', 'itsm.ticket.view')).resolves.toBe(session);
    expect(mocks.getSession).toHaveBeenCalledWith({ tenantSlug: 'novatech-msp' });
  });

  it('redirects an unauthenticated visitor to login', async () => {
    mocks.getSession.mockResolvedValue(null);
    await expect(requireTenantAccess('novatech-msp')).rejects.toThrow('redirect:/login');
  });

  it('hides the route if the session does not grant its permission', async () => {
    mocks.getSession.mockResolvedValue({ ...session, permissions: [] });
    await expect(requireTenantAccess('novatech-msp', 'platform.audit.view')).rejects.toThrow('not-found');
  });

  it('hides the route if a different tenant session reaches the page', async () => {
    mocks.getSession.mockResolvedValue({ ...session, tenantSlug: 'another-tenant' });
    await expect(requireTenantAccess('novatech-msp')).rejects.toThrow('not-found');
  });

  it('protects the dashboard independently of its parent layout', async () => {
    mocks.getSession.mockResolvedValue(null);
    await expect(DashboardPage({ params: Promise.resolve({ tenantSlug: 'novatech-msp' }) }))
      .rejects.toThrow('redirect:/login');
    expect(mocks.getOrganizationBySlug).not.toHaveBeenCalled();
    expect(mocks.withTenant).not.toHaveBeenCalled();
  });

  it('protects ticket detail independently of its parent layout', async () => {
    mocks.getSession.mockResolvedValue(null);
    await expect(TicketDetailPage({ params: Promise.resolve({ tenantSlug: 'novatech-msp', ticketId: 'ticket-id' }) }))
      .rejects.toThrow('redirect:/login');
    expect(mocks.getOrganizationBySlug).not.toHaveBeenCalled();
    expect(mocks.withTenant).not.toHaveBeenCalled();
  });

  it('rejects a ticket from another tenant before retrieving its comments', async () => {
    mocks.getOrganizationBySlug.mockResolvedValue({ id: 'tenant-id' });
    mocks.withTenant.mockImplementation(async (_id, operation) => operation({}));
    mocks.getTicket.mockResolvedValue({ id: 'ticket-id', tenantId: 'another-tenant-id' });
    await expect(TicketDetailPage({ params: Promise.resolve({ tenantSlug: 'novatech-msp', ticketId: 'ticket-id' }) }))
      .rejects.toThrow('not-found');
    expect(mocks.listComments).not.toHaveBeenCalled();
  });
});
