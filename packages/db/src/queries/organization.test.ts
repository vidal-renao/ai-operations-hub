import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getOrganizationBySlug, toggleOrganizationModule, updateOrganizationModules } from './organization.js';

const mocks = vi.hoisted(() => ({
  withTenant: vi.fn(),
  getDb: vi.fn(),
  getServiceDb: vi.fn(),
  lookup: vi.fn(),
  audit: vi.fn(),
  lock: vi.fn(),
  selectRows: vi.fn(),
  update: vi.fn(),
  set: vi.fn(),
  where: vi.fn(),
}));
vi.mock('../client.js', () => ({
  withTenant: mocks.withTenant, getDb: mocks.getDb, getServiceDb: mocks.getServiceDb,
}));
vi.mock('../audit.js', () => ({ audit: mocks.audit }));

const selection = {
  from: () => selection,
  where: () => selection,
  for: mocks.lock,
  limit: mocks.selectRows,
};
const db = {
  select: () => selection,
  update: mocks.update,
};

beforeEach(() => {
  vi.resetAllMocks();
  mocks.withTenant.mockImplementation(async (_tenantId, operation) => operation(db));
  mocks.lock.mockReturnValue(selection);
  mocks.selectRows.mockResolvedValue([{ id: 'tenant-id', activeModules: ['itsm'] }]);
  mocks.update.mockReturnValue({ set: mocks.set });
  mocks.set.mockReturnValue({ where: mocks.where });
  mocks.where.mockResolvedValue(undefined);
  mocks.audit.mockResolvedValue(undefined);
});

const dependencies = [
  { id: 'itsm', dependsOn: [] }, { id: 'crm', dependsOn: [] },
  { id: 'msp_crm', dependsOn: ['itsm', 'crm'] }, { id: 'real_estate', dependsOn: ['crm'] },
];
const input = { tenantId: 'tenant-id', moduleId: 'crm', activate: true, actorId: 'user-id', moduleDependencies: dependencies };

it('resolves the slug with the service connection before the runtime tenant context is available', async () => {
  const row = { id: 'tenant-id', slug: 'sample' };
  mocks.lookup.mockResolvedValue([row]);
  mocks.getServiceDb.mockReturnValue({ select: () => ({ from: () => ({ where: mocks.lookup }) }) });

  await expect(getOrganizationBySlug('sample')).resolves.toEqual(row);
  expect(mocks.getDb).not.toHaveBeenCalled();
  expect(mocks.lookup).toHaveBeenCalledOnce();
});

it('scopes a module update to the organization ID within a runtime transaction', async () => {
  await updateOrganizationModules('tenant-id', ['crm']);
  expect(mocks.withTenant).toHaveBeenCalledWith('tenant-id', expect.any(Function));
  expect(mocks.set).toHaveBeenCalledWith(expect.objectContaining({ activeModules: ['crm'] }));
  expect(mocks.getDb).not.toHaveBeenCalled();
});

describe('toggleOrganizationModule — atomic update and audit', () => {
  it('locks the organization and writes the update and audit inside the tenant transaction', async () => {
    await toggleOrganizationModule(input);
    expect(mocks.withTenant).toHaveBeenCalledWith('tenant-id', expect.any(Function));
    expect(mocks.lock).toHaveBeenCalledWith('update');
    expect(mocks.set).toHaveBeenCalledWith(expect.objectContaining({ activeModules: ['itsm', 'crm'] }));
    expect(mocks.audit).toHaveBeenCalledWith(db, expect.objectContaining({
      tenantId: 'tenant-id', actorId: 'user-id', action: 'module.activate',
      entityType: 'organization', entityId: 'tenant-id', payload: { moduleId: 'crm' },
    }));
    expect(mocks.lock.mock.invocationCallOrder[0]).toBeLessThan(mocks.update.mock.invocationCallOrder[0]!);
    expect(mocks.where.mock.invocationCallOrder[0]).toBeLessThan(mocks.audit.mock.invocationCallOrder[0]!);
    expect(mocks.getDb).not.toHaveBeenCalled();
  });

  it('deactivates a module without affecting the others', async () => {
    mocks.selectRows.mockResolvedValue([{ id: 'tenant-id', activeModules: ['itsm', 'crm'] }]);
    await toggleOrganizationModule({ ...input, activate: false });
    expect(mocks.set).toHaveBeenCalledWith(expect.objectContaining({ activeModules: ['itsm'] }));
    expect(mocks.audit).toHaveBeenCalledWith(db, expect.objectContaining({ action: 'module.deactivate' }));
  });

  it('does not duplicate an already active module', async () => {
    mocks.selectRows.mockResolvedValue([{ id: 'tenant-id', activeModules: ['crm'] }]);
    await toggleOrganizationModule(input);
    expect(mocks.set).toHaveBeenCalledWith(expect.objectContaining({ activeModules: ['crm'] }));
  });

  it('does not update or audit when the organization does not exist', async () => {
    mocks.selectRows.mockResolvedValue([]);
    await expect(toggleOrganizationModule(input)).rejects.toThrow('Organization not found');
    expect(mocks.update).not.toHaveBeenCalled();
    expect(mocks.audit).not.toHaveBeenCalled();
  });

  it('propagates audit failure to the surrounding transaction', async () => {
    mocks.audit.mockRejectedValue(new Error('audit unavailable'));
    await expect(toggleOrganizationModule(input)).rejects.toThrow('audit unavailable');
  });

  it('rejects activation without its required modules inside the locked transaction', async () => {
    mocks.selectRows.mockResolvedValue([{ id: 'tenant-id', activeModules: ['itsm'] }]);
    await expect(toggleOrganizationModule({ ...input, moduleId: 'msp_crm' })).rejects.toThrow('requires crm');
    expect(mocks.update).not.toHaveBeenCalled();
    expect(mocks.audit).not.toHaveBeenCalled();
  });

  it('rejects deactivation while another active module depends on it', async () => {
    mocks.selectRows.mockResolvedValue([{ id: 'tenant-id', activeModules: ['itsm', 'crm', 'msp_crm'] }]);
    await expect(toggleOrganizationModule({ ...input, activate: false })).rejects.toThrow('msp_crm requires crm');
    expect(mocks.update).not.toHaveBeenCalled();
    expect(mocks.audit).not.toHaveBeenCalled();
  });
});
