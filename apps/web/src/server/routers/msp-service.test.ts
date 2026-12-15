import { beforeEach, describe, expect, it, vi } from 'vitest';
import { mspServiceRouter } from './msp-service';

const mocks = vi.hoisted(() => ({
  org: vi.fn(), tx: vi.fn(), audit: vi.fn(), account: vi.fn(),
  assets: vi.fn(), assetOptions: vi.fn(), asset: vi.fn(), assetCreate: vi.fn(), assetUpdate: vi.fn(), conflicts: vi.fn(),
  maintenance: vi.fn(), maintenanceGet: vi.fn(), maintenanceCreate: vi.fn(), maintenanceUpdate: vi.fn(),
  ticket: vi.fn(), ticketSet: vi.fn(), contract: vi.fn(),
}));
vi.mock('@hub/db', () => ({
  TenantRowNotFoundError: class TenantRowNotFoundError extends Error {},
  getOrganizationBySlug: mocks.org, withTenant: mocks.tx, audit: mocks.audit,
  getCrmAccount: mocks.account,
  listMspAssets: mocks.assets, listMspAssetOptions: mocks.assetOptions, getMspAsset: mocks.asset,
  createMspAsset: mocks.assetCreate, updateMspAsset: mocks.assetUpdate,
  countAssetContractConflicts: mocks.conflicts,
  listMspMaintenance: mocks.maintenance, getMspMaintenance: mocks.maintenanceGet,
  createMspMaintenance: mocks.maintenanceCreate, updateMspMaintenance: mocks.maintenanceUpdate,
  getMspTicketForUpdate: mocks.ticket, setMspTicketContract: mocks.ticketSet,
  getMspContract: mocks.contract,
}));

const tenantId = '10000000-0000-4000-8000-000000000001';
const accountA = '20000000-0000-4000-8000-000000000002';
const accountB = '30000000-0000-4000-8000-000000000003';
const assetId = '40000000-0000-4000-8000-000000000004';
const ticketId = '50000000-0000-4000-8000-000000000005';
const contractId = '60000000-0000-4000-8000-000000000006';
const maintenanceId = '70000000-0000-4000-8000-000000000007';
const now = new Date('2026-01-01T00:00:00Z');
const db = { scoped: true };
const asset = { id: assetId, tenantId, accountId: accountA, name: 'Server', type: 'server', serialNumber: null,
  status: 'active', assignedTo: null, createdAt: now, updatedAt: now };
const item = { id: maintenanceId, tenantId, assetId, title: 'Check', scheduledAt: now, notes: null, createdAt: now, updatedAt: now };
const ticket = { id: ticketId, tenantId, assetId, contractId: null };
function caller(perms = ['crm.record.manage', 'itsm.ticket.edit', 'itsm.asset.manage'], actorId = 'actor') {
  return mspServiceRouter.createCaller({ tenantSlug: 'msp-a', userPermissions: perms, actorId });
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.org.mockResolvedValue({ id: tenantId, activeModules: ['crm', 'itsm', 'msp_crm'] });
  mocks.tx.mockImplementation(async (_tenant: string, fn: (connection: { scoped: boolean }) => unknown) => fn(db));
  mocks.account.mockResolvedValue({ id: accountA });
  mocks.assets.mockResolvedValue([asset]);
  mocks.assetOptions.mockResolvedValue([{ id: assetId, name: 'Server' }]);
  mocks.asset.mockResolvedValue(asset);
  mocks.assetCreate.mockResolvedValue(asset);
  mocks.assetUpdate.mockResolvedValue(asset);
  mocks.conflicts.mockResolvedValue(0);
  mocks.maintenance.mockResolvedValue([item]);
  mocks.maintenanceGet.mockResolvedValue(item);
  mocks.maintenanceCreate.mockResolvedValue(item);
  mocks.maintenanceUpdate.mockResolvedValue(item);
  mocks.ticket.mockResolvedValue(ticket);
  mocks.ticketSet.mockResolvedValue({ ...ticket, contractId });
  mocks.contract.mockResolvedValue({ id: contractId, tenantId, accountId: accountA });
});

describe('IT/MSP assets, scheduled work and ticket contracts', () => {
  it('rejects anonymous, forged tenant, and insufficient permissions before DB', async () => {
    await expect(caller([], '').assets.list({ tenantSlug: 'msp-a' })).rejects.toMatchObject({ code: 'UNAUTHORIZED' });
    await expect(caller().assets.list({ tenantSlug: 'msp-b' })).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(caller(['crm.record.view']).assets.create({ tenantSlug: 'msp-a', accountId: accountA, name: 'Server', type: 'server' }))
      .rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(caller(['itsm.ticket.edit']).tickets.linkContract({ tenantSlug: 'msp-a', id: ticketId, contractId }))
      .rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(caller(['crm.record.manage']).maintenance.create({ tenantSlug: 'msp-a', assetId, title: 'Check', scheduledAt: now.toISOString() }))
      .rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(caller(['itsm.asset.manage']).assets.list({ tenantSlug: 'msp-a' }))
      .rejects.toMatchObject({ code: 'FORBIDDEN' });
    expect(mocks.org).not.toHaveBeenCalled();
  });

  it('requires CRM and ITSM modules', async () => {
    mocks.org.mockResolvedValue({ id: tenantId, activeModules: ['crm', 'itsm'] });
    await expect(caller().maintenance.list({ tenantSlug: 'msp-a' })).rejects.toMatchObject({ code: 'NOT_FOUND' });
    expect(mocks.maintenance).not.toHaveBeenCalled();
  });

  it('creates customer asset and audit in the same tenant transaction', async () => {
    await caller().assets.create({ tenantSlug: 'msp-a', accountId: accountA, name: 'Server', type: 'server' });
    expect(mocks.account).toHaveBeenCalledWith(db, tenantId, accountA);
    expect(mocks.assetCreate).toHaveBeenCalledWith(db, tenantId, expect.objectContaining({ accountId: accountA }));
    expect(mocks.audit).toHaveBeenCalledWith(db, expect.objectContaining({ actorId: 'actor', action: 'msp.asset.create' }));
    expect(mocks.tx).toHaveBeenCalledOnce();
  });

  it('rejects foreign accounts and conflicting reassignment', async () => {
    mocks.account.mockResolvedValue(null);
    await expect(caller().assets.create({ tenantSlug: 'msp-a', accountId: accountB, name: 'Server', type: 'server' }))
      .rejects.toMatchObject({ code: 'BAD_REQUEST' });
    expect(mocks.assetCreate).not.toHaveBeenCalled();
    mocks.account.mockResolvedValue({ id: accountB });
    mocks.conflicts.mockResolvedValue(1);
    await expect(caller().assets.update({ tenantSlug: 'msp-a', id: assetId, accountId: accountB }))
      .rejects.toMatchObject({ code: 'BAD_REQUEST' });
    expect(mocks.assetUpdate).not.toHaveBeenCalled();
  });

  it('records maintenance without scheduling an execution', async () => {
    await caller().maintenance.create({ tenantSlug: 'msp-a', assetId, title: 'Check', scheduledAt: now.toISOString() });
    expect(mocks.asset).toHaveBeenCalledWith(db, tenantId, assetId);
    expect(mocks.maintenanceCreate).toHaveBeenCalledWith(db, tenantId, expect.objectContaining({ scheduledAt: now }));
    expect(mocks.audit).toHaveBeenCalledWith(db, expect.objectContaining({ action: 'msp.maintenance.create' }));
  });

  it('checks asset and contract customer before ticket association', async () => {
    mocks.contract.mockResolvedValue({ id: contractId, tenantId, accountId: accountB });
    await expect(caller().tickets.linkContract({ tenantSlug: 'msp-a', id: ticketId, contractId }))
      .rejects.toMatchObject({ code: 'BAD_REQUEST' });
    expect(mocks.ticketSet).not.toHaveBeenCalled();
    mocks.contract.mockResolvedValue({ id: contractId, tenantId, accountId: accountA });
    await caller().tickets.linkContract({ tenantSlug: 'msp-a', id: ticketId, contractId });
    expect(mocks.ticketSet).toHaveBeenCalledWith(db, tenantId, ticketId, contractId);
    expect(mocks.audit).toHaveBeenCalledWith(db, expect.objectContaining({ action: 'msp.ticket.contract' }));
  });

  it('allows detaching a contract but hides foreign ticket IDs', async () => {
    await caller().tickets.linkContract({ tenantSlug: 'msp-a', id: ticketId, contractId: null });
    expect(mocks.ticketSet).toHaveBeenCalledWith(db, tenantId, ticketId, null);
    mocks.ticket.mockResolvedValue(null);
    await expect(caller().tickets.linkContract({ tenantSlug: 'msp-a', id: ticketId, contractId }))
      .rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it('propagates audit failure to the transaction', async () => {
    mocks.audit.mockRejectedValue(new Error('audit failure'));
    await expect(caller().maintenance.create({ tenantSlug: 'msp-a', assetId, title: 'Check', scheduledAt: now.toISOString() }))
      .rejects.toThrow('audit failure');
  });
});
