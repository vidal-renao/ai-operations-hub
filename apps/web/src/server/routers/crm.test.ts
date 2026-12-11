import { beforeEach, describe, expect, it, vi } from 'vitest';
import { crmRouter } from './crm';

const mocks = vi.hoisted(() => ({
  organization: vi.fn(), transaction: vi.fn(), audit: vi.fn(),
  listAccounts: vi.fn(), getAccount: vi.fn(), createAccount: vi.fn(), updateAccount: vi.fn(), options: vi.fn(),
  listContacts: vi.fn(), getContact: vi.fn(), createContact: vi.fn(), updateContact: vi.fn(),
}));
vi.mock('@hub/db', () => ({
  TenantRowNotFoundError: class TenantRowNotFoundError extends Error {},
  getOrganizationBySlug: mocks.organization, withTenant: mocks.transaction, audit: mocks.audit,
  listCrmAccounts: mocks.listAccounts, getCrmAccount: mocks.getAccount,
  createCrmAccount: mocks.createAccount, updateCrmAccount: mocks.updateAccount,
  listCrmAccountOptions: mocks.options,
  listCrmContacts: mocks.listContacts, getCrmContact: mocks.getContact,
  createCrmContact: mocks.createContact, updateCrmContact: mocks.updateContact,
  listSectorCrmAccounts: mocks.listAccounts, getSectorCrmAccount: mocks.getAccount,
  createSectorCrmAccount: mocks.createAccount, updateSectorCrmAccount: mocks.updateAccount,
  listSectorCrmContacts: mocks.listContacts, getSectorCrmContact: mocks.getContact,
  createSectorCrmContact: mocks.createContact, updateSectorCrmContact: mocks.updateContact,
}));

const id = '10000000-0000-4000-8000-000000000001';
const accountId = '20000000-0000-4000-8000-000000000002';
const db = { transaction: 'test-transaction' };
const record = { id, tenantId: 'tenant-a-id', name: 'Example', email: null, phone: null, notes: null, createdAt: new Date('2026-01-01T00:00:00Z'), updatedAt: new Date('2026-01-01T00:00:00Z') };

function caller(permissions = ['crm.record.manage', 'crm.record.view'], actorId = 'actor-id') {
  return crmRouter.createCaller({ tenantSlug: 'tenant-a', userPermissions: permissions, actorId });
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.organization.mockResolvedValue({ id: 'tenant-a-id', activeModules: ['crm'] });
  mocks.transaction.mockImplementation(async (_tenant: string, operation: (connection: typeof db) => unknown) => operation(db));
  mocks.listAccounts.mockResolvedValue([record]);
  mocks.listContacts.mockResolvedValue([{ ...record, accountId: null }]);
  mocks.getAccount.mockResolvedValue(record);
  mocks.getContact.mockResolvedValue({ ...record, accountId: null });
  mocks.createAccount.mockResolvedValue(record);
  mocks.createContact.mockResolvedValue({ ...record, accountId });
  mocks.updateAccount.mockResolvedValue(record);
  mocks.updateContact.mockResolvedValue({ ...record, accountId: null });
  mocks.options.mockResolvedValue([{ id, name: 'Example' }]);
});

describe('FR-CRMCORE-01/03 — CRM permissions and company scope', () => {
  it('rejects anonymous callers before database access', async () => {
    await expect(caller([], '').accounts.list({ tenantSlug: 'tenant-a' })).rejects.toMatchObject({ code: 'UNAUTHORIZED' });
    expect(mocks.organization).not.toHaveBeenCalled();
  });

  it('rejects a forged tenant even for an owner', async () => {
    await expect(caller(['*']).contacts.list({ tenantSlug: 'tenant-b' })).rejects.toMatchObject({ code: 'FORBIDDEN' });
    expect(mocks.organization).not.toHaveBeenCalled();
  });

  it('allows readers to list but prevents mutation', async () => {
    const reader = caller(['crm.record.view']);
    const rows = await reader.accounts.list({ tenantSlug: 'tenant-a', query: 'Ex', limit: 21, offset: 20 });
    expect(rows[0]!.name).toBe('Example');
    expect(mocks.listAccounts).toHaveBeenCalledWith(db, 'tenant-a-id', { query: 'Ex', limit: 21, offset: 20 });
    await expect(reader.accounts.create({ tenantSlug: 'tenant-a', name: 'Example' })).rejects.toMatchObject({ code: 'FORBIDDEN' });
    expect(mocks.createAccount).not.toHaveBeenCalled();
  });

  it('allows CRM managers to read the records and associations needed for editing', async () => {
    const manager = caller(['crm.record.manage']);
    await expect(manager.accounts.list({ tenantSlug: 'tenant-a' })).resolves.toHaveLength(1);
    await expect(manager.accounts.options({ tenantSlug: 'tenant-a' })).resolves.toHaveLength(1);
  });

  it('returns NOT_FOUND when CRM is inactive', async () => {
    mocks.organization.mockResolvedValue({ id: 'tenant-a-id', activeModules: ['itsm'] });
    await expect(caller().contacts.list({ tenantSlug: 'tenant-a' })).rejects.toMatchObject({ code: 'NOT_FOUND' });
    expect(mocks.listContacts).not.toHaveBeenCalled();
  });

  it('rejects invalid input before querying records', async () => {
    await expect(caller().contacts.create({ tenantSlug: 'tenant-a', firstName: 'Example', lastName: 'Contact', email: 'invalid' })).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    await expect(caller().accounts.list({ tenantSlug: 'tenant-a', offset: -1 })).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    expect(mocks.organization).not.toHaveBeenCalled();
  });

  it('hides an unknown or foreign account ID', async () => {
    mocks.getAccount.mockResolvedValue(null);
    await expect(caller().accounts.get({ tenantSlug: 'tenant-a', id })).rejects.toMatchObject({ code: 'NOT_FOUND' });
    expect(mocks.getAccount).toHaveBeenCalledWith(db, 'tenant-a-id', id);
  });

  it('rejects linking a contact to a foreign account before insertion', async () => {
    mocks.getAccount.mockResolvedValue(null);
    await expect(caller().contacts.create({ tenantSlug: 'tenant-a', firstName: 'Test', lastName: 'Contact', accountId })).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    expect(mocks.getAccount).toHaveBeenCalledWith(db, 'tenant-a-id', accountId);
    expect(mocks.createContact).not.toHaveBeenCalled();
    expect(mocks.audit).not.toHaveBeenCalled();
  });

  it('creates records and their audit entry using the same transaction and verified actor', async () => {
    await caller().accounts.create({ tenantSlug: 'tenant-a', name: 'Example' });
    expect(mocks.createAccount).toHaveBeenCalledWith(db, expect.objectContaining({ tenantId: 'tenant-a-id', name: 'Example' }));
    expect(mocks.audit).toHaveBeenCalledWith(db, expect.objectContaining({ tenantId: 'tenant-a-id', actorId: 'actor-id', entityId: id }));
    expect(mocks.transaction).toHaveBeenCalledOnce();
  });

  it('propagates audit failure to the transaction', async () => {
    mocks.audit.mockRejectedValue(new Error('audit failure'));
    await expect(caller().contacts.create({ tenantSlug: 'tenant-a', firstName: 'Test', lastName: 'Contact' })).rejects.toThrow('audit failure');
  });

  it('does not audit an update to a missing or foreign contact', async () => {
    mocks.updateContact.mockResolvedValue(null);
    await expect(caller().contacts.update({ tenantSlug: 'tenant-a', id, firstName: 'Example' })).rejects.toMatchObject({ code: 'NOT_FOUND' });
    expect(mocks.audit).not.toHaveBeenCalled();
  });

  it('lists account options from the authorized tenant', async () => {
    await expect(caller().accounts.options({ tenantSlug: 'tenant-a' })).resolves.toEqual([{ id, name: 'Example' }]);
    expect(mocks.options).toHaveBeenCalledWith(db, 'tenant-a-id');
  });
});
