import { beforeEach, describe, expect, it, vi } from 'vitest';
import { crmActivityRouter } from './crm-activity';

const mocks = vi.hoisted(() => ({
  organization: vi.fn(), transaction: vi.fn(), account: vi.fn(), contact: vi.fn(), deal: vi.fn(), task: vi.fn(), activity: vi.fn(),
}));
vi.mock('@hub/db', () => ({
  TenantRowNotFoundError: class TenantRowNotFoundError extends Error {},
  getOrganizationBySlug: mocks.organization,
  withTenant: mocks.transaction,
  getCrmAccount: mocks.account,
  getCrmContact: mocks.contact,
  getCrmDeal: mocks.deal,
  getCrmTask: mocks.task,
  listCrmActivity: mocks.activity,
}));

const entityId = '10000000-0000-4000-8000-000000000001';
const db = { scoped: true };
function caller(permissions: string[] = ['crm.record.view'], actorId = 'actor') {
  return crmActivityRouter.createCaller({ tenantSlug: 'tenant-a', userPermissions: permissions, actorId });
}
const input = { tenantSlug: 'tenant-a', entityType: 'crm_account' as const, entityId };

beforeEach(() => {
  vi.resetAllMocks();
  mocks.organization.mockResolvedValue({ id: 'tenant-a-id', activeModules: ['crm'] });
  mocks.transaction.mockImplementation(async (_tenant: string, fn: (connection: { scoped: boolean }) => unknown) => fn(db));
  mocks.account.mockResolvedValue({ id: entityId });
  mocks.deal.mockResolvedValue({ id: entityId });
  mocks.task.mockResolvedValue({ id: entityId });
  mocks.activity.mockResolvedValue([{
    id: '20000000-0000-4000-8000-000000000002', action: 'crm.account.create',
    actorId: 'actor', createdAt: new Date('2026-01-01T00:00:00Z'),
  }]);
});

describe('CRM activity', () => {
  it('requires identity and CRM read permission before database access', async () => {
    await expect(caller([], '').list(input)).rejects.toMatchObject({ code: 'UNAUTHORIZED' });
    await expect(caller([]).list(input)).rejects.toMatchObject({ code: 'FORBIDDEN' });
    expect(mocks.organization).not.toHaveBeenCalled();
  });

  it('rejects forged tenant and foreign or missing records', async () => {
    await expect(caller().list({ ...input, tenantSlug: 'tenant-b' })).rejects.toMatchObject({ code: 'FORBIDDEN' });
    mocks.account.mockResolvedValue(null);
    await expect(caller().list(input)).rejects.toMatchObject({ code: 'NOT_FOUND' });
    expect(mocks.activity).not.toHaveBeenCalled();
  });

  it('reads only an existing record from the active tenant and excludes payload', async () => {
    const rows = await caller().list(input);
    expect(mocks.account).toHaveBeenCalledWith(db, 'tenant-a-id', entityId);
    expect(mocks.activity).toHaveBeenCalledWith(db, 'tenant-a-id', 'crm_account', entityId, 20, 0);
    expect(rows).toEqual([{
      id: '20000000-0000-4000-8000-000000000002', action: 'crm.account.create',
      actorId: 'actor', createdAt: '2026-01-01T00:00:00.000Z',
    }]);
  });

  it('rejects invalid pagination before a lookup', async () => {
    await expect(caller().list({ ...input, limit: 101 })).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    expect(mocks.organization).not.toHaveBeenCalled();
  });

  it.each([
    ['crm_deal', 'deal'], ['crm_task', 'task'],
  ] as const)('scopes %s activity to an existing tenant record', async (entityType, mockName) => {
    await caller().list({ ...input, entityType });
    expect(mocks[mockName]).toHaveBeenCalledWith(db, 'tenant-a-id', entityId);
    expect(mocks.activity).toHaveBeenCalledWith(db, 'tenant-a-id', entityType, entityId, 20, 0);
    mocks[mockName].mockResolvedValue(null);
    await expect(caller().list({ ...input, entityType })).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });
});
