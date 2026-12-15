import { beforeEach, describe, expect, it, vi } from 'vitest';
import { crmRouter } from './crm';

const mocks = vi.hoisted(() => ({
  organization: vi.fn(), transaction: vi.fn(), audit: vi.fn(),
  getAccount: vi.fn(), getContact: vi.fn(), contactOptions: vi.fn(),
  listDeals: vi.fn(), getDeal: vi.fn(), createDeal: vi.fn(), updateDeal: vi.fn(), dealOptions: vi.fn(),
  listTasks: vi.fn(), getTask: vi.fn(), createTask: vi.fn(), updateTask: vi.fn(),
}));
vi.mock('@hub/db', () => ({
  TenantRowNotFoundError: class TenantRowNotFoundError extends Error {},
  getOrganizationBySlug: mocks.organization, withTenant: mocks.transaction, audit: mocks.audit,
  getCrmAccount: mocks.getAccount, getCrmContact: mocks.getContact, listCrmContactOptions: mocks.contactOptions,
  listCrmDeals: mocks.listDeals, getCrmDeal: mocks.getDeal, createCrmDeal: mocks.createDeal,
  updateCrmDeal: mocks.updateDeal, listCrmDealOptions: mocks.dealOptions,
  getSectorCrmAccount: mocks.getAccount, getSectorCrmContact: mocks.getContact,
  listSectorCrmDeals: mocks.listDeals, getSectorCrmDeal: mocks.getDeal,
  createSectorCrmDeal: mocks.createDeal, updateSectorCrmDeal: mocks.updateDeal,
  listCrmTasks: mocks.listTasks, getCrmTask: mocks.getTask, createCrmTask: mocks.createTask, updateCrmTask: mocks.updateTask,
}));

const ID = '10000000-0000-4000-8000-000000000001';
const LINK = '20000000-0000-4000-8000-000000000002';
const DATE = new Date('2026-11-29T12:00:00Z');
const db = { transaction: 'crm-work-test' };
const deal = { id: ID, tenantId: 'tenant-id', title: 'Initial opportunity', notes: null, accountId: LINK, contactId: null, stage: 'lead', amount: '0.00', currency: 'CHF', createdAt: DATE, updatedAt: DATE };
const task = { id: ID, tenantId: 'tenant-id', title: 'Call customer', notes: null, dueAt: null, completed: false, dealId: null, createdAt: DATE, updatedAt: DATE };
function caller(permissions = ['crm.record.view', 'crm.record.manage'], actorId = 'verified-user') {
  return crmRouter.createCaller({ tenantSlug: 'company-a', userPermissions: permissions, actorId });
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.organization.mockResolvedValue({ id: 'tenant-id', activeModules: ['crm'] });
  mocks.transaction.mockImplementation(async (_tenant: string, operation: (connection: typeof db) => unknown) => operation(db));
  mocks.getAccount.mockResolvedValue({ id: LINK });
  mocks.getContact.mockResolvedValue({ id: LINK });
  mocks.contactOptions.mockResolvedValue([{ id: LINK, name: 'Customer' }]);
  mocks.dealOptions.mockResolvedValue([{ id: LINK, title: 'Initial opportunity' }]);
  mocks.listDeals.mockResolvedValue([deal]);
  mocks.getDeal.mockResolvedValue(deal);
  mocks.createDeal.mockResolvedValue(deal);
  mocks.updateDeal.mockResolvedValue(deal);
  mocks.listTasks.mockResolvedValue([task]);
  mocks.getTask.mockResolvedValue(task);
  mocks.createTask.mockResolvedValue(task);
  mocks.updateTask.mockResolvedValue(task);
});

describe('CRM opportunities and visible task reminders', () => {
  it('rejects a missing session and forged tenant before DB access', async () => {
    await expect(caller([], '').deals.list({ tenantSlug: 'company-a' })).rejects.toMatchObject({ code: 'UNAUTHORIZED' });
    await expect(caller(['*']).tasks.list({ tenantSlug: 'company-b' })).rejects.toMatchObject({ code: 'FORBIDDEN' });
    expect(mocks.organization).not.toHaveBeenCalled();
  });

  it('allows viewing and denies mutation to readers', async () => {
    await expect(caller(['crm.record.view']).deals.list({ tenantSlug: 'company-a' })).resolves.toHaveLength(1);
    await expect(caller(['crm.record.view']).tasks.create({ tenantSlug: 'company-a', title: 'Call' })).rejects.toMatchObject({ code: 'FORBIDDEN' });
    expect(mocks.createTask).not.toHaveBeenCalled();
  });

  it('allows managers to load related record choices', async () => {
    const manager = caller(['crm.record.manage']);
    await expect(manager.contacts.options({ tenantSlug: 'company-a' })).resolves.toEqual([{ id: LINK, name: 'Customer' }]);
    await expect(manager.deals.options({ tenantSlug: 'company-a' })).resolves.toEqual([{ id: LINK, title: 'Initial opportunity' }]);
  });

  it('rejects a disabled CRM module', async () => {
    mocks.organization.mockResolvedValue({ id: 'tenant-id', activeModules: ['itsm'] });
    await expect(caller().deals.list({ tenantSlug: 'company-a' })).rejects.toMatchObject({ code: 'NOT_FOUND' });
    expect(mocks.listDeals).not.toHaveBeenCalled();
  });

  it('serializes opportunity timestamps without exposing a commercial stage', async () => {
    const result = await caller().deals.get({ tenantSlug: 'company-a', id: ID });
    expect(result).toMatchObject({ title: 'Initial opportunity', createdAt: DATE.toISOString() });
    expect(result).toHaveProperty('stage', 'lead');
    expect(result).not.toHaveProperty('tenantId');
    expect(mocks.getDeal).toHaveBeenCalledWith(db, 'tenant-id', ID);
  });

  it('returns NOT_FOUND for an unknown or foreign opportunity', async () => {
    mocks.getDeal.mockResolvedValue(null);
    await expect(caller().deals.get({ tenantSlug: 'company-a', id: ID })).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it('rejects foreign company and contact associations before creating an opportunity', async () => {
    mocks.getAccount.mockResolvedValue(null);
    await expect(caller().deals.create({ tenantSlug: 'company-a', title: 'New', accountId: LINK, stage: 'lead', amount: '0', currency: 'CHF' })).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    mocks.getAccount.mockResolvedValue({ id: LINK });
    mocks.getContact.mockResolvedValue(null);
    await expect(caller().deals.create({ tenantSlug: 'company-a', title: 'New', accountId: LINK, contactId: LINK, stage: 'lead', amount: '0', currency: 'CHF' })).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    expect(mocks.createDeal).not.toHaveBeenCalled();
    expect(mocks.audit).not.toHaveBeenCalled();
  });

  it('creates an opportunity and audit using the same transaction and session actor', async () => {
    await caller().deals.create({ tenantSlug: 'company-a', title: 'New', accountId: LINK, contactId: LINK, stage: 'lead', amount: '0', currency: 'CHF' });
    expect(mocks.createDeal).toHaveBeenCalledWith(db, { tenantId: 'tenant-id', title: 'New', notes: null, accountId: LINK, contactId: LINK, stage: 'lead', amount: '0', currency: 'CHF' });
    expect(mocks.audit).toHaveBeenCalledWith(db, expect.objectContaining({ actorId: 'verified-user', action: 'crm.deal.create', entityId: ID }));
    expect(mocks.transaction).toHaveBeenCalledOnce();
  });

  it('updates only supplied opportunity fields and audits field names', async () => {
    await caller().deals.update({ tenantSlug: 'company-a', id: ID, notes: null, accountId: LINK });
    expect(mocks.updateDeal).toHaveBeenCalledWith(db, 'tenant-id', ID, { notes: null, accountId: LINK });
    expect(mocks.audit).toHaveBeenCalledWith(db, expect.objectContaining({ payload: { fields: ['notes', 'accountId'] } }));
  });

  it('returns NOT_FOUND and avoids audit for an invisible opportunity update', async () => {
    mocks.updateDeal.mockResolvedValue(null);
    await expect(caller().deals.update({ tenantSlug: 'company-a', id: ID, title: 'New' })).rejects.toMatchObject({ code: 'NOT_FOUND' });
    expect(mocks.audit).not.toHaveBeenCalled();
  });

  it('rejects malformed task dates and pagination before DB', async () => {
    await expect(caller().tasks.create({ tenantSlug: 'company-a', title: 'Call', dueAt: 'not-a-date' })).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    await expect(caller().tasks.list({ tenantSlug: 'company-a', limit: 101 })).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    expect(mocks.organization).not.toHaveBeenCalled();
  });

  it('converts a dated task and links only a same-tenant opportunity', async () => {
    await caller().tasks.create({ tenantSlug: 'company-a', title: 'Call', dueAt: DATE.toISOString(), dealId: LINK });
    expect(mocks.getDeal).toHaveBeenCalledWith(db, 'tenant-id', LINK);
    expect(mocks.createTask).toHaveBeenCalledWith(db, { tenantId: 'tenant-id', title: 'Call', notes: null, dueAt: DATE, completed: false, dealId: LINK });
    expect(mocks.audit).toHaveBeenCalledWith(db, expect.objectContaining({ action: 'crm.task.create', actorId: 'verified-user' }));
  });

  it('rejects a foreign opportunity before creating a task', async () => {
    mocks.getDeal.mockResolvedValue(null);
    await expect(caller().tasks.create({ tenantSlug: 'company-a', title: 'Call', dealId: LINK })).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    expect(mocks.createTask).not.toHaveBeenCalled();
  });

  it('lists visible reminder dates with completion filtering and scoped pagination', async () => {
    await caller().tasks.list({ tenantSlug: 'company-a', completed: false, dueBefore: DATE.toISOString(), offset: 20 });
    expect(mocks.listTasks).toHaveBeenCalledWith(db, 'tenant-id', { completed: false, dueBefore: DATE, limit: 50, offset: 20 });
  });

  it('allows clearing a date and relation while explicitly marking completion', async () => {
    await caller().tasks.update({ tenantSlug: 'company-a', id: ID, completed: true, dueAt: null, dealId: null });
    expect(mocks.updateTask).toHaveBeenCalledWith(db, 'tenant-id', ID, { dueAt: null, completed: true, dealId: null });
    expect(mocks.audit).toHaveBeenCalledWith(db, expect.objectContaining({ action: 'crm.task.update', payload: { fields: ['dueAt', 'completed', 'dealId'] } }));
  });

  it('returns NOT_FOUND for unknown tasks without auditing a change', async () => {
    mocks.getTask.mockResolvedValue(null);
    await expect(caller().tasks.get({ tenantSlug: 'company-a', id: ID })).rejects.toMatchObject({ code: 'NOT_FOUND' });
    mocks.updateTask.mockResolvedValue(null);
    await expect(caller().tasks.update({ tenantSlug: 'company-a', id: ID, completed: true })).rejects.toMatchObject({ code: 'NOT_FOUND' });
    expect(mocks.audit).not.toHaveBeenCalled();
  });

  it('propagates audit failure so the transaction cannot report success', async () => {
    mocks.audit.mockRejectedValue(new Error('audit failure'));
    await expect(caller().tasks.create({ tenantSlug: 'company-a', title: 'Call' })).rejects.toThrow('audit failure');
  });
});
