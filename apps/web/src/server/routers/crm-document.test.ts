import { beforeEach, describe, expect, it, vi } from 'vitest';
import { crmDocumentRouter } from './crm-document';

const mocks = vi.hoisted(() => ({
  organization: vi.fn(), transaction: vi.fn(), account: vi.fn(), contact: vi.fn(), deal: vi.fn(), task: vi.fn(), document: vi.fn(),
  available: vi.fn(), list: vi.fn(), create: vi.fn(), remove: vi.fn(), audit: vi.fn(),
}));
vi.mock('@hub/db', () => ({
  TenantRowNotFoundError: class TenantRowNotFoundError extends Error {},
  getOrganizationBySlug: mocks.organization,
  withTenant: mocks.transaction,
  getCrmAccount: mocks.account,
  getCrmContact: mocks.contact,
  getCrmDeal: mocks.deal,
  getCrmTask: mocks.task,
  getCrmLinkableDocument: mocks.document,
  listCrmLinkableDocuments: mocks.available,
  listCrmDocumentLinks: mocks.list,
  createCrmDocumentLink: mocks.create,
  deleteCrmDocumentLink: mocks.remove,
  audit: mocks.audit,
}));

const tenantId = '10000000-0000-4000-8000-000000000001';
const targetId = '20000000-0000-4000-8000-000000000002';
const documentId = '30000000-0000-4000-8000-000000000003';
const linkId = '40000000-0000-4000-8000-000000000004';
const db = { scoped: true };
const target = { tenantSlug: 'tenant-a', targetType: 'account' as const, targetId };

function caller(permissions: string[] = ['crm.record.manage', 'docs.view'], actorId = 'actor') {
  return crmDocumentRouter.createCaller({ tenantSlug: 'tenant-a', userPermissions: permissions, actorId });
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.organization.mockResolvedValue({ id: tenantId, activeModules: ['crm', 'documents'] });
  mocks.transaction.mockImplementation(async (_tenant: string, fn: (connection: { scoped: boolean }) => unknown) => fn(db));
  mocks.account.mockResolvedValue({ id: targetId });
  mocks.contact.mockResolvedValue({ id: targetId });
  mocks.deal.mockResolvedValue({ id: targetId });
  mocks.task.mockResolvedValue({ id: targetId });
  mocks.document.mockResolvedValue({ id: documentId });
  mocks.available.mockResolvedValue([{
    id: documentId, filename: 'contract.pdf', mime: 'application/pdf', status: 'indexed',
    createdAt: new Date('2026-01-01T00:00:00Z'),
  }]);
  mocks.list.mockResolvedValue([{
    id: linkId, documentId, filename: 'contract.pdf', mime: 'application/pdf', status: 'indexed',
    createdBy: 'actor', createdAt: new Date('2026-01-01T00:00:00Z'),
  }]);
  mocks.create.mockResolvedValue({ link: { id: linkId, documentId }, created: true });
  mocks.remove.mockResolvedValue({ id: linkId, documentId, accountId: targetId, contactId: null, dealId: null, taskId: null });
});

describe('CRM document association boundary', () => {
  it('requires verified actor, CRM permission and document permission before DB', async () => {
    await expect(caller([], '').list(target)).rejects.toMatchObject({ code: 'UNAUTHORIZED' });
    await expect(caller(['docs.view']).list(target)).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(caller(['crm.record.view']).list(target)).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(caller(['crm.record.view', 'docs.view']).attach({ ...target, documentId })).rejects.toMatchObject({ code: 'FORBIDDEN' });
    expect(mocks.organization).not.toHaveBeenCalled();
  });

  it('rejects forged tenant and unavailable modules', async () => {
    await expect(caller().list({ ...target, tenantSlug: 'tenant-b' })).rejects.toMatchObject({ code: 'FORBIDDEN' });
    mocks.organization.mockResolvedValue({ id: tenantId, activeModules: ['crm'] });
    await expect(caller().list(target)).rejects.toMatchObject({ code: 'NOT_FOUND' });
    expect(mocks.transaction).not.toHaveBeenCalled();
  });

  it('lists only after checking the target and returns metadata without document contents', async () => {
    const rows = await caller(['crm.record.view', 'docs.view']).list(target);
    expect(mocks.account).toHaveBeenCalledWith(db, tenantId, targetId);
    expect(mocks.list).toHaveBeenCalledWith(db, tenantId, 'account', targetId, 20, 0);
    expect(rows).toEqual([{
      id: linkId, documentId, filename: 'contract.pdf', mime: 'application/pdf', status: 'indexed',
      createdBy: 'actor', createdAt: '2026-01-01T00:00:00.000Z',
    }]);
  });

  it('hides a foreign CRM target and foreign document before insertion', async () => {
    mocks.contact.mockResolvedValue(null);
    await expect(caller().attach({ ...target, targetType: 'contact', documentId })).rejects.toMatchObject({ code: 'NOT_FOUND' });
    mocks.document.mockResolvedValue(null);
    await expect(caller().attach({ ...target, documentId })).rejects.toMatchObject({ code: 'NOT_FOUND' });
    expect(mocks.create).not.toHaveBeenCalled();
    expect(mocks.audit).not.toHaveBeenCalled();
  });

  it('attaches and audits in the same transaction with verified actor', async () => {
    await caller().attach({ ...target, documentId });
    expect(mocks.create).toHaveBeenCalledWith(db, {
      tenantId, documentId, accountId: targetId, contactId: null, dealId: null, taskId: null, createdBy: 'actor',
    });
    expect(mocks.audit).toHaveBeenCalledWith(db, expect.objectContaining({
      actorId: 'actor', tenantId, entityId: linkId, action: 'crm.document.attach',
    }));
    expect(mocks.transaction).toHaveBeenCalledOnce();
  });

  it.each([['deal', 'deal'], ['task', 'task']] as const)('checks and links a tenant %s', async (targetType, mockName) => {
    await caller().attach({ ...target, targetType, documentId });
    expect(mocks[mockName]).toHaveBeenCalledWith(db, tenantId, targetId);
    expect(mocks.create).toHaveBeenCalledWith(db, expect.objectContaining({
      dealId: targetType === 'deal' ? targetId : null,
      taskId: targetType === 'task' ? targetId : null,
    }));
  });

  it('returns the existing link without a second audit for duplicate attachment', async () => {
    mocks.create.mockResolvedValue({ link: { id: linkId, documentId }, created: false });
    await expect(caller().attach({ ...target, documentId })).resolves.toEqual({ id: linkId, documentId });
    expect(mocks.audit).not.toHaveBeenCalled();
  });

  it('detaches within tenant and rolls back on audit failure', async () => {
    mocks.audit.mockRejectedValue(new Error('audit failed'));
    await expect(caller().detach({ tenantSlug: 'tenant-a', id: linkId })).rejects.toThrow('audit failed');
    expect(mocks.remove).toHaveBeenCalledWith(db, tenantId, linkId);
    expect(mocks.audit).toHaveBeenCalledWith(db, expect.objectContaining({ action: 'crm.document.detach', entityId: linkId }));
  });

  it('provides paginated document options with a bounded filename search', async () => {
    const rows = await caller(['crm.record.view', 'docs.view']).available({ tenantSlug: 'tenant-a', query: 'contract', limit: 21, offset: 20 });
    expect(mocks.available).toHaveBeenCalledWith(db, tenantId, 'contract', 21, 20);
    expect(rows[0]!.createdAt).toBe('2026-01-01T00:00:00.000Z');
    await expect(caller().available({ tenantSlug: 'tenant-a', limit: 101 })).rejects.toMatchObject({ code: 'BAD_REQUEST' });
  });
});
