import { beforeEach, describe, expect, it, vi } from 'vitest';
import { realEstateCrmRouter } from './real-estate-crm';
const mocks = vi.hoisted(() => ({
  organization: vi.fn(),
  transaction: vi.fn(),
  audit: vi.fn(),
  functions: Object.fromEntries(
    [
      'getRealEstateSettings',
      'getRealEstateSettingsForUpdate',
      'setRealEstateCurrency',
      'getCrmContact',
      'listRealEstatePropertyOptions',
      'listRealEstateOfferOptions',
      'listRealEstateProperties',
      'getRealEstateProperty',
      'getRealEstatePropertyForUpdate',
      'createRealEstateProperty',
      'updateRealEstateProperty',
      'listRealEstateProspects',
      'getRealEstateProspect',
      'getRealEstateProspectForUpdate',
      'createRealEstateProspect',
      'updateRealEstateProspect',
      'listRealEstateVisits',
      'getRealEstateVisit',
      'getRealEstateVisitForUpdate',
      'createRealEstateVisit',
      'updateRealEstateVisit',
      'listRealEstateOffers',
      'getRealEstateOffer',
      'getRealEstateOfferForUpdate',
      'createRealEstateOffer',
      'updateRealEstateOffer',
      'listRealEstateOperations',
      'getRealEstateOperation',
      'getRealEstateOperationForUpdate',
      'createRealEstateOperation',
      'updateRealEstateOperation',
    ].map((name) => [name, vi.fn()]),
  ) as Record<string, ReturnType<typeof vi.fn>>,
}));
vi.mock('@hub/db', () => ({
  TenantRowNotFoundError: class TenantRowNotFoundError extends Error {},
  ...mocks.functions,
  getOrganizationBySlug: mocks.organization,
  withTenant: mocks.transaction,
  audit: mocks.audit,
}));
const ID = '10000000-0000-4000-8000-000000000001';
const CONTACT = '20000000-0000-4000-8000-000000000002';
const PROPERTY = '30000000-0000-4000-8000-000000000003';
const TENANT = '40000000-0000-4000-8000-000000000004';
const DATE = new Date('2026-11-29T12:00:00Z');
const db = { transaction: 'real-estate-test' };
const property = {
  id: PROPERTY,
  tenantId: TENANT,
  title: 'Flat',
  address: 'Main street',
  propertyType: 'Flat',
  bedrooms: 2,
  notes: null,
  ownerContactId: CONTACT,
  priceMinor: null,
  currency: null,
  createdAt: DATE,
  updatedAt: DATE,
};
const prospect = {
  id: ID,
  tenantId: TENANT,
  contactId: CONTACT,
  location: null,
  propertyType: null,
  minBedrooms: null,
  budgetMinMinor: null,
  budgetMaxMinor: null,
  currency: null,
  notes: null,
  createdAt: DATE,
  updatedAt: DATE,
};
const visit = {
  id: ID,
  tenantId: TENANT,
  propertyId: PROPERTY,
  contactId: CONTACT,
  startsAt: DATE,
  notes: null,
  createdAt: DATE,
  updatedAt: DATE,
};
const offer = {
  id: ID,
  tenantId: TENANT,
  propertyId: PROPERTY,
  contactId: CONTACT,
  amountMinor: '9007199254740993',
  currency: 'EUR',
  status: 'registered',
  notes: null,
  createdAt: DATE,
  updatedAt: DATE,
};
const operation = {
  id: ID,
  tenantId: TENANT,
  propertyId: PROPERTY,
  contactId: null,
  offerId: null,
  status: 'open',
  notes: null,
  createdAt: DATE,
  updatedAt: DATE,
};
function fn(name: string) {
  return mocks.functions[name]!;
}
function caller(permissions = ['crm.record.view', 'crm.record.manage'], actorId = 'verified-user') {
  return realEstateCrmRouter.createCaller({
    tenantSlug: 'agency-a',
    userPermissions: permissions,
    actorId,
  });
}
beforeEach(() => {
  vi.resetAllMocks();
  mocks.organization.mockResolvedValue({ id: TENANT, activeModules: ['real_estate', 'crm'] });
  mocks.transaction.mockImplementation(
    async (_tenant: string, action: (connection: typeof db) => unknown) => action(db),
  );
  fn('getCrmContact').mockResolvedValue({ id: CONTACT });
  fn('getRealEstateSettings').mockResolvedValue({ tenantId: TENANT, currency: 'EUR' });
  fn('getRealEstateSettingsForUpdate').mockResolvedValue({ tenantId: TENANT, currency: 'EUR' });
  fn('setRealEstateCurrency').mockResolvedValue({ tenantId: TENANT, currency: 'JPY' });
  for (const [entity, record] of [
    ['Property', property],
    ['Prospect', prospect],
    ['Visit', visit],
    ['Offer', offer],
    ['Operation', operation],
  ] as const) {
    const plural = entity === 'Property' ? 'Properties' : `${entity}s`;
    fn(`listRealEstate${plural}`).mockResolvedValue([record]);
    fn(`getRealEstate${entity}`).mockResolvedValue(record);
    fn(`getRealEstate${entity}ForUpdate`).mockResolvedValue(record);
    fn(`createRealEstate${entity}`).mockResolvedValue(record);
    fn(`updateRealEstate${entity}`).mockResolvedValue(record);
  }
  fn('listRealEstatePropertyOptions').mockResolvedValue([{ id: PROPERTY, title: 'Flat' }]);
  fn('listRealEstateOfferOptions').mockResolvedValue([offer]);
});

describe('Real estate authorization and typed boundaries', () => {
  it('rejects absent sessions and foreign tenant requests before DB', async () => {
    await expect(caller([], '').properties.list({ tenantSlug: 'agency-a' })).rejects.toMatchObject({
      code: 'UNAUTHORIZED',
    });
    await expect(caller(['*']).operations.list({ tenantSlug: 'agency-b' })).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
    expect(mocks.organization).not.toHaveBeenCalled();
  });
  it('checks module activation without branching on the industry', async () => {
    mocks.organization.mockResolvedValue({ id: TENANT, activeModules: ['crm', 'itsm'] });
    await expect(caller().properties.list({ tenantSlug: 'agency-a' })).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
    expect(fn('listRealEstateProperties')).not.toHaveBeenCalled();
  });
  it('permits viewing but rejects mutation without manage permission', async () => {
    await expect(
      caller(['crm.record.view']).properties.get({ tenantSlug: 'agency-a', id: PROPERTY }),
    ).resolves.toMatchObject({ title: 'Flat' });
    await expect(
      caller(['crm.record.view']).properties.create({ tenantSlug: 'agency-a', title: 'Flat' }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });
  it('rejects malformed IDs, dates and money before the database', async () => {
    await expect(
      caller().offers.create({
        tenantSlug: 'agency-a',
        propertyId: PROPERTY,
        contactId: CONTACT,
        amountMinor: '1.5',
      }),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    await expect(
      caller().visits.create({
        tenantSlug: 'agency-a',
        propertyId: PROPERTY,
        contactId: CONTACT,
        startsAt: 'tomorrow',
      }),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    await expect(
      caller().properties.get({ tenantSlug: 'agency-a', id: 'foreign' }),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    expect(mocks.organization).not.toHaveBeenCalled();
  });
  it('returns NOT_FOUND for invisible entities before mutation or audit', async () => {
    fn('getRealEstatePropertyForUpdate').mockResolvedValue(null);
    await expect(
      caller().properties.update({ tenantSlug: 'agency-a', id: PROPERTY, notes: 'Changed' }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
    expect(fn('updateRealEstateProperty')).not.toHaveBeenCalled();
    expect(mocks.audit).not.toHaveBeenCalled();
  });
  it('rejects a foreign owner contact', async () => {
    fn('getCrmContact').mockResolvedValue(null);
    await expect(
      caller().properties.create({
        tenantSlug: 'agency-a',
        title: 'Flat',
        ownerContactId: CONTACT,
      }),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    expect(fn('createRealEstateProperty')).not.toHaveBeenCalled();
  });
});

describe('Agency currency and exact snapshot amounts', () => {
  it('has no currency default and validates ISO minor unit scales', async () => {
    fn('getRealEstateSettings').mockResolvedValue(null);
    fn('getRealEstateSettingsForUpdate').mockResolvedValue(null);
    await expect(caller().settings.get({ tenantSlug: 'agency-a' })).resolves.toBeNull();
    await expect(
      caller().settings.setCurrency({ tenantSlug: 'agency-a', currency: 'ABC' }),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    expect(fn('setRealEstateCurrency')).not.toHaveBeenCalled();
  });
  it('sets currency transactionally without rewriting existing records', async () => {
    await expect(
      caller().settings.setCurrency({ tenantSlug: 'agency-a', currency: 'JPY' }),
    ).resolves.toEqual({ currency: 'JPY' });
    expect(fn('setRealEstateCurrency')).toHaveBeenCalledWith(db, TENANT, 'JPY');
    expect(fn('updateRealEstateOffer')).not.toHaveBeenCalled();
    expect(mocks.audit).toHaveBeenCalledWith(
      db,
      expect.objectContaining({ action: 'real_estate.currency.set', actorId: 'verified-user' }),
    );
  });
  it('requires configured currency only when a property has a price', async () => {
    fn('getRealEstateSettings').mockResolvedValue(null);
    fn('getRealEstateSettingsForUpdate').mockResolvedValue(null);
    await expect(
      caller().properties.create({ tenantSlug: 'agency-a', title: 'Flat' }),
    ).resolves.toMatchObject({ priceMinor: null });
    await expect(
      caller().properties.create({
        tenantSlug: 'agency-a',
        title: 'Flat',
        priceMinor: '9007199254740993',
        expectedCurrency: 'EUR',
      }),
    ).rejects.toMatchObject({ code: 'PRECONDITION_FAILED' });
  });
  it('preserves monetary strings beyond Number safe integer precision', async () => {
    await caller().properties.create({
      tenantSlug: 'agency-a',
      title: 'Flat',
      priceMinor: '9007199254740993',
      expectedCurrency: 'EUR',
    });
    expect(fn('createRealEstateProperty')).toHaveBeenCalledWith(
      db,
      expect.objectContaining({ priceMinor: '9007199254740993', currency: 'EUR' }),
    );
  });
  it('preserves an existing property currency after settings change', async () => {
    fn('getRealEstatePropertyForUpdate').mockResolvedValue({
      ...property,
      priceMinor: '123',
      currency: 'JPY',
    });
    await caller().properties.update({
      tenantSlug: 'agency-a',
      id: PROPERTY,
      priceMinor: '456',
      expectedCurrency: 'JPY',
    });
    expect(fn('updateRealEstateProperty')).toHaveBeenCalledWith(db, TENANT, PROPERTY, {
      priceMinor: '456',
      currency: 'JPY',
    });
    expect(fn('getRealEstateSettings')).not.toHaveBeenCalled();
  });
  it('rejects a stale expected currency before a new monetary write', async () => {
    await expect(
      caller().properties.create({
        tenantSlug: 'agency-a',
        title: 'Flat',
        priceMinor: '100',
        expectedCurrency: 'JPY',
      }),
    ).rejects.toMatchObject({ code: 'CONFLICT' });
    expect(fn('createRealEstateProperty')).not.toHaveBeenCalled();
  });
  it('requires a currency confirmation for a new monetary write', async () => {
    await expect(
      caller().properties.create({ tenantSlug: 'agency-a', title: 'Flat', priceMinor: '100' }),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    expect(fn('createRealEstateProperty')).not.toHaveBeenCalled();
  });
  it('clears a property price and its currency snapshot together', async () => {
    fn('getRealEstatePropertyForUpdate').mockResolvedValue({
      ...property,
      priceMinor: '123',
      currency: 'EUR',
    });
    await caller().properties.update({ tenantSlug: 'agency-a', id: PROPERTY, priceMinor: null });
    expect(fn('updateRealEstateProperty')).toHaveBeenCalledWith(db, TENANT, PROPERTY, {
      priceMinor: null,
      currency: null,
    });
  });
});

describe('Interested contact preferences and property matching', () => {
  it('checks minimum and maximum budgets with exact integer arithmetic', async () => {
    await expect(
      caller().prospects.create({
        tenantSlug: 'agency-a',
        contactId: CONTACT,
        budgetMinMinor: '9007199254740994',
        budgetMaxMinor: '9007199254740993',
      }),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    expect(fn('createRealEstateProspect')).not.toHaveBeenCalled();
  });
  it('creates a same-tenant prospect with an explicit currency snapshot', async () => {
    await caller().prospects.create({
      tenantSlug: 'agency-a',
      contactId: CONTACT,
      budgetMaxMinor: '100000',
      expectedCurrency: 'EUR',
      propertyType: 'Flat',
      minBedrooms: 2,
    });
    expect(fn('createRealEstateProspect')).toHaveBeenCalledWith(
      db,
      expect.objectContaining({
        tenantId: TENANT,
        contactId: CONTACT,
        budgetMaxMinor: '100000',
        currency: 'EUR',
        propertyType: 'Flat',
      }),
    );
    expect(fn('getCrmContact')).toHaveBeenCalledWith(db, TENANT, CONTACT);
  });
  it('checks the effective budget range on a partial update', async () => {
    fn('getRealEstateProspectForUpdate').mockResolvedValue({
      ...prospect,
      budgetMinMinor: '10',
      budgetMaxMinor: '20',
      currency: 'EUR',
    });
    await expect(
      caller().prospects.update({ tenantSlug: 'agency-a', id: ID, budgetMinMinor: '30' }),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    expect(fn('updateRealEstateProspect')).not.toHaveBeenCalled();
  });
  it('matches preferences and exact budgets only in the stored currency', async () => {
    fn('getRealEstateProspect').mockResolvedValue({
      ...prospect,
      location: 'Old Town',
      propertyType: 'Flat',
      minBedrooms: 2,
      budgetMinMinor: '100',
      budgetMaxMinor: '200',
      currency: 'JPY',
    });
    await caller().properties.match({ tenantSlug: 'agency-a', prospectId: ID });
    expect(fn('listRealEstateProperties')).toHaveBeenCalledWith(db, TENANT, {
      limit: 50,
      offset: 0,
      location: 'Old Town',
      propertyType: 'Flat',
      minBedrooms: 2,
      currency: 'JPY',
      minPriceMinor: '100',
      maxPriceMinor: '200',
    });
  });
  it('requires currency for an ad hoc monetary property search', async () => {
    await expect(
      caller().properties.list({ tenantSlug: 'agency-a', maxPriceMinor: '1000' }),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    expect(fn('listRealEstateProperties')).not.toHaveBeenCalled();
  });
});

describe('Dated visits, recorded offers and operation status', () => {
  it('creates a dated visit with tenant-scoped property and contact checks', async () => {
    await caller().visits.create({
      tenantSlug: 'agency-a',
      propertyId: PROPERTY,
      contactId: CONTACT,
      startsAt: DATE.toISOString(),
    });
    expect(fn('getRealEstateProperty')).toHaveBeenCalledWith(db, TENANT, PROPERTY);
    expect(fn('getCrmContact')).toHaveBeenCalledWith(db, TENANT, CONTACT);
    expect(fn('createRealEstateVisit')).toHaveBeenCalledWith(
      db,
      expect.objectContaining({ startsAt: DATE }),
    );
  });
  it('rejects an invisible visit property before insertion', async () => {
    fn('getRealEstateProperty').mockResolvedValue(null);
    await expect(
      caller().visits.create({
        tenantSlug: 'agency-a',
        propertyId: PROPERTY,
        contactId: CONTACT,
        startsAt: DATE.toISOString(),
      }),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    expect(fn('createRealEstateVisit')).not.toHaveBeenCalled();
  });
  it('records an offer amount without automatic price or commission calculations', async () => {
    await caller().offers.create({
      tenantSlug: 'agency-a',
      propertyId: PROPERTY,
      contactId: CONTACT,
      amountMinor: '9007199254740993',
      expectedCurrency: 'EUR',
    });
    expect(fn('createRealEstateOffer')).toHaveBeenCalledWith(
      db,
      expect.objectContaining({
        amountMinor: '9007199254740993',
        currency: 'EUR',
        status: 'registered',
      }),
    );
  });
  it('accepts or rejects recorded offers while preserving currency', async () => {
    fn('getRealEstateOfferForUpdate').mockResolvedValue({ ...offer, currency: 'JPY' });
    await caller().offers.update({
      tenantSlug: 'agency-a',
      id: ID,
      status: 'accepted',
      amountMinor: '1',
      expectedCurrency: 'JPY',
    });
    expect(fn('updateRealEstateOffer')).toHaveBeenCalledWith(db, TENANT, ID, {
      status: 'accepted',
      amountMinor: '1',
    });
    expect(fn('getRealEstateSettings')).not.toHaveBeenCalled();
    await caller().offers.update({ tenantSlug: 'agency-a', id: ID, status: 'rejected' });
  });
  it('rejects an operation linked to an offer for a different property', async () => {
    fn('getRealEstateOffer').mockResolvedValue({ ...offer, propertyId: CONTACT });
    await expect(
      caller().operations.create({ tenantSlug: 'agency-a', propertyId: PROPERTY, offerId: ID }),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    expect(fn('createRealEstateOperation')).not.toHaveBeenCalled();
  });
  it('supports explicit open, closed and cancelled operation states', async () => {
    await caller().operations.create({
      tenantSlug: 'agency-a',
      propertyId: PROPERTY,
      status: 'open',
    });
    await caller().operations.update({ tenantSlug: 'agency-a', id: ID, status: 'closed' });
    expect(fn('updateRealEstateOperation')).toHaveBeenCalledWith(db, TENANT, ID, {
      status: 'closed',
    });
    await caller().operations.update({ tenantSlug: 'agency-a', id: ID, status: 'cancelled' });
  });
  it('writes audit metadata in the same transaction and propagates failures', async () => {
    mocks.audit.mockRejectedValue(new Error('audit unavailable'));
    await expect(
      caller().visits.create({
        tenantSlug: 'agency-a',
        propertyId: PROPERTY,
        contactId: CONTACT,
        startsAt: DATE.toISOString(),
      }),
    ).rejects.toThrow('audit unavailable');
    expect(mocks.audit).toHaveBeenCalledWith(
      db,
      expect.objectContaining({ actorId: 'verified-user', action: 'real_estate.visit.create' }),
    );
  });
});
