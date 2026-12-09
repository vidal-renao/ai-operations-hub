import { beforeEach, describe, expect, it, vi } from 'vitest';
import { mspCrmRouter } from './msp-crm';

const mocks = vi.hoisted(() => ({
  org: vi.fn(), tx: vi.fn(), audit: vi.fn(), account: vi.fn(), settings: vi.fn(), setCurrency: vi.fn(),
  contractList: vi.fn(), contractOptions: vi.fn(), contractGet: vi.fn(), contractCreate: vi.fn(), contractUpdate: vi.fn(),
  quoteList: vi.fn(), quoteGet: vi.fn(), quoteLock: vi.fn(), quoteCreate: vi.fn(), quoteUpdate: vi.fn(),
  lines: vi.fn(), replaceLines: vi.fn(),
}));
vi.mock('@hub/db', () => ({
  TenantRowNotFoundError: class TenantRowNotFoundError extends Error {},
  getOrganizationBySlug: mocks.org, withTenant: mocks.tx, audit: mocks.audit,
  getCrmAccount: mocks.account, getMspSettings: mocks.settings, getMspSettingsForUpdate: mocks.settings, setMspCurrency: mocks.setCurrency,
  listMspContracts: mocks.contractList, listMspContractOptions: mocks.contractOptions, getMspContract: mocks.contractGet,
  createMspContract: mocks.contractCreate, updateMspContract: mocks.contractUpdate,
  listMspQuotes: mocks.quoteList, getMspQuote: mocks.quoteGet,
  getMspQuoteForUpdate: mocks.quoteLock, createMspQuote: mocks.quoteCreate,
  updateMspQuote: mocks.quoteUpdate, listMspQuoteLines: mocks.lines,
  replaceMspQuoteLines: mocks.replaceLines,
}));

const tenantId = '10000000-0000-4000-8000-000000000001';
const accountId = '20000000-0000-4000-8000-000000000002';
const quoteId = '30000000-0000-4000-8000-000000000003';
const db = { transaction: true };
const now = new Date('2026-01-01T00:00:00Z');
const quote = {
  id: quoteId, tenantId, accountId, title: 'Support', notes: null, currency: 'EUR',
  status: 'draft', pricingMode: 'manual', totalMinor: '1200', createdAt: now, updatedAt: now,
};
const contract = {
  id: quoteId, tenantId, accountId, title: 'Support', notes: null, startsAt: null, renewsAt: null,
  slaMode: 'record_only', responseLowMinutes: null, responseMediumMinutes: null,
  responseHighMinutes: null, responseCriticalMinutes: null, createdAt: now, updatedAt: now,
};
function caller(permissions = ['crm.record.manage'], actorId = 'actor') {
  return mspCrmRouter.createCaller({ tenantSlug: 'tenant-a', userPermissions: permissions, actorId });
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.org.mockResolvedValue({ id: tenantId, activeModules: ['crm', 'itsm', 'msp_crm'] });
  mocks.tx.mockImplementation(async (_tenant: string, fn: (connection: { transaction: boolean }) => unknown) => fn(db));
  mocks.account.mockResolvedValue({ id: accountId });
  mocks.settings.mockResolvedValue({ tenantId, currency: 'EUR' });
  mocks.setCurrency.mockResolvedValue({ tenantId, currency: 'JPY' });
  mocks.contractList.mockResolvedValue([contract]);
  mocks.contractOptions.mockResolvedValue([{ id: quoteId, title: 'Support', accountId }]);
  mocks.contractGet.mockResolvedValue(contract);
  mocks.contractCreate.mockResolvedValue(contract);
  mocks.contractUpdate.mockResolvedValue(contract);
  mocks.quoteList.mockResolvedValue([quote]);
  mocks.quoteGet.mockResolvedValue(quote);
  mocks.quoteLock.mockResolvedValue(quote);
  mocks.quoteCreate.mockResolvedValue(quote);
  mocks.quoteUpdate.mockResolvedValue(quote);
  mocks.lines.mockResolvedValue([]);
});

describe('IT/MSP CRM scope and quote pricing', () => {
  it('denies anonymous, forged tenant and readers who attempt writes before DB', async () => {
    await expect(caller([], '').quotes.list({ tenantSlug: 'tenant-a' })).rejects.toMatchObject({ code: 'UNAUTHORIZED' });
    await expect(caller().quotes.list({ tenantSlug: 'tenant-b' })).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(caller(['crm.record.view']).settings.setCurrency({ tenantSlug: 'tenant-a', currency: 'EUR' })).rejects.toMatchObject({ code: 'FORBIDDEN' });
    expect(mocks.org).not.toHaveBeenCalled();
  });

  it('requires both CRM and ITSM modules', async () => {
    mocks.org.mockResolvedValue({ id: tenantId, activeModules: ['crm', 'itsm'] });
    await expect(caller().contracts.list({ tenantSlug: 'tenant-a' })).rejects.toMatchObject({ code: 'NOT_FOUND' });
    expect(mocks.contractList).not.toHaveBeenCalled();
  });

  it('validates company currency using known minor units', async () => {
    await expect(caller().settings.setCurrency({ tenantSlug: 'tenant-a', currency: 'ABC' })).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    expect(mocks.setCurrency).not.toHaveBeenCalled();
    await expect(caller().settings.setCurrency({ tenantSlug: 'tenant-a', currency: 'JPY' })).resolves.toEqual({ currency: 'JPY' });
    expect(mocks.audit).toHaveBeenCalledWith(db, expect.objectContaining({ actorId: 'actor', action: 'msp.currency.set' }));
  });

  it('creates a contract only with a tenant-scoped customer and audit in same transaction', async () => {
    await caller().contracts.create({ tenantSlug: 'tenant-a', accountId, title: 'Support', slaMode: 'business_hours', responseCriticalMinutes: 30 });
    expect(mocks.account).toHaveBeenCalledWith(db, tenantId, accountId);
    expect(mocks.contractCreate).toHaveBeenCalledWith(db, tenantId, expect.objectContaining({ slaMode: 'business_hours', responseCriticalMinutes: 30 }));
    expect(mocks.audit).toHaveBeenCalledWith(db, expect.objectContaining({ action: 'msp.contract.create' }));
    expect(mocks.tx).toHaveBeenCalledOnce();
  });

  it('rejects foreign account, missing settings and invalid SLA targets', async () => {
    mocks.account.mockResolvedValue(null);
    await expect(caller().quotes.create({ tenantSlug: 'tenant-a', accountId, title: 'Quote', expectedCurrency: 'EUR', pricingMode: 'manual', manualTotalMinor: '1200' }))
      .rejects.toMatchObject({ code: 'BAD_REQUEST' });
    expect(mocks.quoteCreate).not.toHaveBeenCalled();
    mocks.account.mockResolvedValue({ id: accountId });
    mocks.settings.mockResolvedValue(null);
    await expect(caller().quotes.create({ tenantSlug: 'tenant-a', accountId, title: 'Quote', expectedCurrency: 'EUR', pricingMode: 'manual', manualTotalMinor: '1200' }))
      .rejects.toMatchObject({ code: 'PRECONDITION_FAILED' });
    await expect(caller().contracts.create({ tenantSlug: 'tenant-a', accountId, title: 'Support', slaMode: 'continuous', responseCriticalMinutes: -1 }))
      .rejects.toMatchObject({ code: 'BAD_REQUEST' });
  });

  it('snapshots company currency and writes exact line total with audit atomically', async () => {
    await caller().quotes.create({ tenantSlug: 'tenant-a', accountId, title: 'Quote', expectedCurrency: 'EUR', pricingMode: 'lines',
      lines: [{ description: 'Support', quantity: '2.5', unitPriceMinor: '100' }] });
    expect(mocks.quoteCreate).toHaveBeenCalledWith(db, tenantId, expect.objectContaining({ currency: 'EUR', totalMinor: '250' }));
    expect(mocks.replaceLines).toHaveBeenCalledWith(db, tenantId, quoteId, [expect.objectContaining({ lineTotalMinor: '250' })]);
    expect(mocks.audit).toHaveBeenCalledWith(db, expect.objectContaining({ action: 'msp.quote.create' }));
    expect(mocks.tx).toHaveBeenCalledOnce();
  });

  it('rejects unapproved rounding before any DB call', async () => {
    await expect(caller().quotes.create({ tenantSlug: 'tenant-a', accountId, title: 'Quote', expectedCurrency: 'EUR', pricingMode: 'lines',
      lines: [{ description: 'Support', quantity: '0.5', unitPriceMinor: '1999' }] }))
      .rejects.toMatchObject({ code: 'BAD_REQUEST' });
    expect(mocks.account).not.toHaveBeenCalled();
  });

  it('enforces draft to sent to accepted/rejected under row lock', async () => {
    await expect(caller().quotes.setStatus({ tenantSlug: 'tenant-a', id: quoteId, status: 'accepted' }))
      .rejects.toMatchObject({ code: 'BAD_REQUEST' });
    expect(mocks.quoteUpdate).not.toHaveBeenCalled();
    await caller().quotes.setStatus({ tenantSlug: 'tenant-a', id: quoteId, status: 'sent' });
    expect(mocks.quoteLock).toHaveBeenCalledWith(db, tenantId, quoteId);
    expect(mocks.quoteUpdate).toHaveBeenCalledWith(db, tenantId, quoteId, { status: 'sent' });
  });

  it('hides foreign IDs and propagates audit failure', async () => {
    mocks.quoteGet.mockResolvedValue(null);
    await expect(caller().quotes.get({ tenantSlug: 'tenant-a', id: quoteId })).rejects.toMatchObject({ code: 'NOT_FOUND' });
    mocks.audit.mockRejectedValue(new Error('audit failure'));
    await expect(caller().quotes.create({ tenantSlug: 'tenant-a', accountId, title: 'Quote', expectedCurrency: 'EUR', pricingMode: 'manual', manualTotalMinor: '1200' }))
      .rejects.toThrow('audit failure');
  });

  it('rejects a stale currency after locking settings before inserting a quote', async () => {
    mocks.settings.mockResolvedValue({ tenantId, currency: 'JPY' });
    await expect(caller().quotes.create({ tenantSlug: 'tenant-a', accountId, title: 'Quote', expectedCurrency: 'EUR', pricingMode: 'manual', manualTotalMinor: '1200' }))
      .rejects.toMatchObject({ code: 'BAD_REQUEST' });
    expect(mocks.quoteCreate).not.toHaveBeenCalled();
  });
});
