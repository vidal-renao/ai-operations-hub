import { beforeEach, describe, expect, it, vi } from 'vitest';
import { toggleModuleAction } from './actions';

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  getOrganizationBySlug: vi.fn(),
  updateOrganizationModules: vi.fn(),
  toggleOrganizationModule: vi.fn(),
  revalidatePath: vi.fn(),
}));
vi.mock('@/lib/auth', () => ({ getSession: mocks.getSession }));
vi.mock('@hub/db', () => ({
  getOrganizationBySlug: mocks.getOrganizationBySlug,
  updateOrganizationModules: mocks.updateOrganizationModules,
  toggleOrganizationModule: mocks.toggleOrganizationModule,
}));
vi.mock('next/cache', () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock('next/navigation', () => ({
  redirect: (path: string) => { throw new Error(`redirect:${path}`); },
  notFound: () => { throw new Error('not-found'); },
}));

function form(moduleId = 'crm', activate = '1'): FormData {
  const data = new FormData();
  data.set('tenantSlug', 'novatech-msp');
  data.set('moduleId', moduleId);
  data.set('activate', activate);
  return data;
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.getSession.mockResolvedValue({
    actorId: 'user-id', tenantId: 'tenant-id', tenantSlug: 'novatech-msp',
    permissions: ['platform.marketplace.manage'],
  });
  mocks.toggleOrganizationModule.mockResolvedValue(undefined);
});

describe('marketplace server action — tenant authorization', () => {
  it('rejects an unauthenticated request before business queries or writes', async () => {
    mocks.getSession.mockResolvedValue(null);
    await expect(toggleModuleAction(form())).rejects.toThrow('redirect:/login');
    expect(mocks.getOrganizationBySlug).not.toHaveBeenCalled();
    expect(mocks.toggleOrganizationModule).not.toHaveBeenCalled();
    expect(mocks.updateOrganizationModules).not.toHaveBeenCalled();
  });

  it('rejects a session for another tenant before writes', async () => {
    mocks.getSession.mockResolvedValue({
      actorId: 'user-id', tenantId: 'other-id', tenantSlug: 'other-tenant', permissions: ['*'],
    });
    await expect(toggleModuleAction(form())).rejects.toThrow('not-found');
    expect(mocks.toggleOrganizationModule).not.toHaveBeenCalled();
  });

  it('requires the marketplace permission', async () => {
    mocks.getSession.mockResolvedValue({
      actorId: 'user-id', tenantId: 'tenant-id', tenantSlug: 'novatech-msp', permissions: ['itsm.ticket.view'],
    });
    await expect(toggleModuleAction(form())).rejects.toThrow('not-found');
    expect(mocks.toggleOrganizationModule).not.toHaveBeenCalled();
  });

  it('rejects unknown module ids', async () => {
    await expect(toggleModuleAction(form('unknown-module'))).rejects.toThrow();
    expect(mocks.toggleOrganizationModule).not.toHaveBeenCalled();
  });

  it('rejects malformed activation values', async () => {
    await expect(toggleModuleAction(form('crm', 'unexpected'))).rejects.toThrow();
    expect(mocks.toggleOrganizationModule).not.toHaveBeenCalled();
  });

  it('uses the authorized tenant and actor in the atomic mutation', async () => {
    await toggleModuleAction(form());
    expect(mocks.toggleOrganizationModule).toHaveBeenCalledWith(expect.objectContaining({
      tenantId: 'tenant-id', moduleId: 'crm', activate: true, actorId: 'user-id',
      moduleDependencies: expect.arrayContaining([expect.objectContaining({ id: 'real_estate', dependsOn: ['crm'] })]),
    }));
    expect(mocks.revalidatePath).toHaveBeenCalledWith('/app/novatech-msp', 'layout');
  });
});
