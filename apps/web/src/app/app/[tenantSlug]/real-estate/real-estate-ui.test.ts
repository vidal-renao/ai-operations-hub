import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RealEstateListing } from './listing';
import { RealEstateEditor } from './editor';
import { saveOfferAction, saveVisitAction, savePropertyAction, setRealEstateCurrencyAction } from './actions';
import RealEstateSettingsPage from './settings/page';

const mocks = vi.hoisted(() => ({
  requireTenantAccess: vi.fn(), estateCaller: vi.fn(), crmCaller: vi.fn(), revalidatePath: vi.fn(),
  propertiesList: vi.fn(), propertiesGet: vi.fn(), propertiesCreate: vi.fn(), propertiesUpdate: vi.fn(), propertiesOptions: vi.fn(), propertiesMatch: vi.fn(),
  prospectsList: vi.fn(), prospectsGet: vi.fn(), prospectsCreate: vi.fn(), prospectsUpdate: vi.fn(),
  visitsList: vi.fn(), visitsGet: vi.fn(), visitsCreate: vi.fn(), visitsUpdate: vi.fn(),
  offersList: vi.fn(), offersGet: vi.fn(), offersCreate: vi.fn(), offersUpdate: vi.fn(), offersOptions: vi.fn(),
  operationsList: vi.fn(), operationsGet: vi.fn(), operationsCreate: vi.fn(), operationsUpdate: vi.fn(),
  settingsGet: vi.fn(), settingsSet: vi.fn(), contactsOptions: vi.fn(),
}));
vi.mock('../authorize', () => ({ requireTenantAccess: mocks.requireTenantAccess }));
vi.mock('@/server/routers/real-estate-crm', () => ({ realEstateCrmRouter: { createCaller: mocks.estateCaller } }));
vi.mock('@/server/routers/crm', () => ({ crmRouter: { createCaller: mocks.crmCaller } }));
vi.mock('next/cache', () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock('next/navigation', () => ({
  redirect: (path: string) => { throw new Error(`redirect:${path}`); },
  notFound: () => { throw new Error('not-found'); },
}));
vi.mock('@/lib/i18n', () => ({ getTranslations: async () => (key: string) => key }));

const id = '11111111-1111-4111-8111-111111111111';
const propertyId = '22222222-2222-4222-8222-222222222222';
const contactId = '33333333-3333-4333-8333-333333333333';
const session = { actorId: 'actor', tenantId: 'tenant-id', tenantSlug: 'estate-a', permissions: ['crm.record.manage'] };
const params = () => Promise.resolve({ tenantSlug: 'estate-a' });
const detailParams = () => Promise.resolve({ tenantSlug: 'estate-a', id });
const property = { id, title: 'Calle Mayor 1', address: 'Calle Mayor', propertyType: 'flat', bedrooms: 3, notes: 'Sunny', ownerContactId: contactId, priceMinor: '12345678', currency: 'EUR' };

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubGlobal('React', React);
  mocks.requireTenantAccess.mockResolvedValue(session);
  mocks.estateCaller.mockReturnValue({
    properties: { list: mocks.propertiesList, get: mocks.propertiesGet, create: mocks.propertiesCreate, update: mocks.propertiesUpdate, options: mocks.propertiesOptions, match: mocks.propertiesMatch },
    prospects: { list: mocks.prospectsList, get: mocks.prospectsGet, create: mocks.prospectsCreate, update: mocks.prospectsUpdate },
    visits: { list: mocks.visitsList, get: mocks.visitsGet, create: mocks.visitsCreate, update: mocks.visitsUpdate },
    offers: { list: mocks.offersList, get: mocks.offersGet, create: mocks.offersCreate, update: mocks.offersUpdate, options: mocks.offersOptions },
    operations: { list: mocks.operationsList, get: mocks.operationsGet, create: mocks.operationsCreate, update: mocks.operationsUpdate },
    settings: { get: mocks.settingsGet, setCurrency: mocks.settingsSet },
  });
  mocks.crmCaller.mockReturnValue({ contacts: { options: mocks.contactsOptions } });
  for (const list of [mocks.propertiesList, mocks.prospectsList, mocks.visitsList, mocks.offersList, mocks.operationsList, mocks.propertiesMatch]) list.mockResolvedValue([]);
  mocks.propertiesGet.mockResolvedValue(property);
  mocks.propertiesCreate.mockResolvedValue(property);
  mocks.visitsCreate.mockResolvedValue({ id });
  mocks.offersCreate.mockResolvedValue({ id });
  mocks.settingsGet.mockResolvedValue({ currency: 'EUR' });
  mocks.propertiesOptions.mockResolvedValue([{ id: propertyId, title: 'Calle Mayor 1' }]);
  mocks.contactsOptions.mockResolvedValue([{ id: contactId, name: 'Ana' }]);
  mocks.offersOptions.mockResolvedValue([]);
});
afterEach(() => vi.unstubAllGlobals());

function baseForm() {
  const data = new FormData();
  data.set('tenantSlug', 'estate-a');
  data.set('id', '');
  data.set('notes', '');
  data.set('expectedCurrency', 'EUR');
  return data;
}

describe('real estate SSR access and paging', () => {
  it('guards the new form before loading contacts or properties', async () => {
    mocks.requireTenantAccess.mockRejectedValue(new Error('not-found'));
    await expect(RealEstateEditor({ section: 'visits', isNew: true, params: params(), searchParams: Promise.resolve({}) }))
      .rejects.toThrow('not-found');
    expect(mocks.requireTenantAccess).toHaveBeenCalledWith('estate-a', 'crm.record.manage');
    expect(mocks.contactsOptions).not.toHaveBeenCalled();
    expect(mocks.propertiesOptions).not.toHaveBeenCalled();
  });

  it('renders a property as read-only with owner and exact amount', async () => {
    mocks.requireTenantAccess.mockResolvedValue({ ...session, permissions: ['crm.record.view'] });
    const page = await RealEstateEditor({ section: 'properties', isNew: false, params: detailParams(), searchParams: Promise.resolve({}) });
    const html = renderToStaticMarkup(page);
    expect(html).toContain('Calle Mayor 1');
    expect(html).toContain('123456.78 EUR');
    expect(html).toContain('Ana');
    expect(html).not.toContain('<form');
    expect(mocks.requireTenantAccess).toHaveBeenCalledWith('estate-a', 'crm.record.view');
  });

  it('keeps the displayed currency in the editing form for later conflict detection', async () => {
    const page = await RealEstateEditor({ section: 'properties', isNew: false, params: detailParams(), searchParams: Promise.resolve({}) });
    const html = renderToStaticMarkup(page);
    expect(html).toContain('name="expectedCurrency" value="EUR"');
    expect(html).toContain('name="price"');
  });

  it('paginates a tenant property search with one lookahead row', async () => {
    mocks.propertiesList.mockResolvedValue(Array.from({ length: 21 }, (_, index) => ({ ...property, id: `row-${index}`, title: `Property ${index}` })));
    const page = await RealEstateListing({ section: 'properties', params: params(), searchParams: Promise.resolve({ q: '  Mayor ', page: '2' }) });
    expect(mocks.propertiesList).toHaveBeenCalledWith({ tenantSlug: 'estate-a', query: 'Mayor', limit: 21, offset: 40 });
    const html = renderToStaticMarkup(page);
    expect(html).toContain('Property 19');
    expect(html).not.toContain('Property 20');
    expect(html).toContain('q=Mayor&amp;page=3');
  });

  it('rejects repeated search parameters before querying the API', async () => {
    await expect(RealEstateListing({ section: 'properties', params: params(), searchParams: Promise.resolve({ q: ['a', 'b'] }) }))
      .rejects.toThrow('not-found');
    expect(mocks.propertiesList).not.toHaveBeenCalled();
  });

  it('shows currency settings without an edit form to a reader', async () => {
    mocks.requireTenantAccess.mockResolvedValue({ ...session, permissions: ['crm.record.view'] });
    const page = await RealEstateSettingsPage({ params: params(), searchParams: Promise.resolve({}) });
    const html = renderToStaticMarkup(page);
    expect(html).toContain('EUR');
    expect(html).not.toContain('<form');
  });

  it('shows prospect matches using a bounded tenant query', async () => {
    mocks.prospectsGet.mockResolvedValue({ id, contactId, location: 'Madrid', propertyType: null, minBedrooms: 2, budgetMinMinor: null, budgetMaxMinor: '20000000', currency: 'EUR', notes: null });
    mocks.propertiesMatch.mockResolvedValue([{ ...property, id: propertyId }]);
    const page = await RealEstateEditor({ section: 'prospects', isNew: false, params: detailParams(), searchParams: Promise.resolve({ matchesPage: '1' }) });
    expect(mocks.propertiesMatch).toHaveBeenCalledWith({ tenantSlug: 'estate-a', prospectId: id, limit: 21, offset: 20 });
    expect(renderToStaticMarkup(page)).toContain('Calle Mayor 1');
  });

  it('selects an operation property before loading its own offer options', async () => {
    const initial = await RealEstateEditor({ section: 'operations', isNew: true, params: params(), searchParams: Promise.resolve({}) });
    expect(renderToStaticMarkup(initial)).toContain('name="propertyId"');
    expect(mocks.offersOptions).not.toHaveBeenCalled();
    const selected = await RealEstateEditor({ section: 'operations', isNew: true, params: params(), searchParams: Promise.resolve({ propertyId }) });
    expect(mocks.offersOptions).toHaveBeenCalledWith({ tenantSlug: 'estate-a', propertyId });
    expect(renderToStaticMarkup(selected)).toContain('name="offerId"');
  });
});

describe('real estate form actions', () => {
  it('stores an exact price in minor units, with tenant from the verified session', async () => {
    const data = baseForm();
    for (const [key, value] of Object.entries({ title: 'Calle Mayor 1', address: 'Madrid', propertyType: '', bedrooms: '3', ownerContactId: '', price: '123456,78' })) data.set(key, value);
    await expect(savePropertyAction(data)).rejects.toThrow(`redirect:/app/estate-a/real-estate/properties/${id}`);
    expect(mocks.propertiesCreate).toHaveBeenCalledWith(expect.objectContaining({ tenantSlug: 'estate-a', priceMinor: '12345678', expectedCurrency: 'EUR', ownerContactId: null, bedrooms: 3 }));
  });

  it('allows a property without price when agency currency has not been set', async () => {
    mocks.settingsGet.mockResolvedValue(null);
    const data = baseForm();
    data.set('expectedCurrency', '');
    for (const [key, value] of Object.entries({ title: 'No price yet', address: '', propertyType: '', bedrooms: '', ownerContactId: '' })) data.set(key, value);
    await expect(savePropertyAction(data)).rejects.toThrow(`redirect:/app/estate-a/real-estate/properties/${id}`);
    expect(mocks.propertiesCreate).toHaveBeenCalledWith(expect.objectContaining({ priceMinor: null }));
  });

  it('rejects a visit wall-clock value without timezone rather than guessing UTC', async () => {
    const data = baseForm();
    data.set('propertyId', propertyId); data.set('contactId', contactId); data.set('startsAt', '2026-12-01T10:00');
    await expect(saveVisitAction(data)).rejects.toThrow('redirect:/app/estate-a/real-estate/visits/new?error=invalid');
    expect(mocks.visitsCreate).not.toHaveBeenCalled();
  });

  it('requires an exact amount and configured currency for offers', async () => {
    const data = baseForm();
    data.set('propertyId', propertyId); data.set('contactId', contactId); data.set('amount', '100.05'); data.set('status', 'registered');
    await expect(saveOfferAction(data)).rejects.toThrow(`redirect:/app/estate-a/real-estate/offers/${id}`);
    expect(mocks.offersCreate).toHaveBeenCalledWith(expect.objectContaining({ amountMinor: '10005', expectedCurrency: 'EUR' }));
    mocks.offersCreate.mockClear();
    mocks.settingsGet.mockResolvedValue(null);
    await expect(saveOfferAction(data)).rejects.toThrow('redirect:/app/estate-a/real-estate/offers/new?error=currencyChanged');
    expect(mocks.offersCreate).not.toHaveBeenCalled();
  });

  it('rejects a currency changed since the form was shown without reinterpreting the amount', async () => {
    const data = baseForm();
    for (const [key, value] of Object.entries({ title: 'Calle Mayor', address: '', propertyType: '', bedrooms: '', ownerContactId: '', price: '100.00' })) data.set(key, value);
    mocks.settingsGet.mockResolvedValue({ currency: 'USD' });
    await expect(savePropertyAction(data)).rejects.toThrow('redirect:/app/estate-a/real-estate/properties/new?error=currencyChanged');
    expect(mocks.propertiesCreate).not.toHaveBeenCalled();
  });

  it('maps a currency conflict detected inside the backend transaction to a safe message', async () => {
    const data = baseForm();
    data.set('propertyId', propertyId); data.set('contactId', contactId); data.set('amount', '100.05'); data.set('status', 'registered');
    // tRPC errors are used by the real API; this branch must not leak DB details.
    const { TRPCError } = await import('@trpc/server');
    mocks.offersCreate.mockRejectedValue(new TRPCError({ code: 'CONFLICT', message: 'internal currency mismatch' }));
    await expect(saveOfferAction(data)).rejects.toThrow('redirect:/app/estate-a/real-estate/offers/new?error=currencyChanged');
  });

  it('rejects a forged tenant before constructing a mutating API caller', async () => {
    const data = baseForm();
    data.set('tenantSlug', 'other-tenant');
    mocks.requireTenantAccess.mockRejectedValue(new Error('redirect:/login'));
    await expect(savePropertyAction(data)).rejects.toThrow('redirect:/login');
    expect(mocks.estateCaller).not.toHaveBeenCalled();
  });

  it('validates the agency currency before saving it', async () => {
    const data = baseForm();
    data.set('currency', 'eur');
    await expect(setRealEstateCurrencyAction(data)).rejects.toThrow('redirect:/app/estate-a/real-estate/settings?saved=1');
    expect(mocks.settingsSet).toHaveBeenCalledWith({ tenantSlug: 'estate-a', currency: 'EUR' });
    data.set('currency', 'ABC');
    mocks.settingsSet.mockClear();
    await expect(setRealEstateCurrencyAction(data)).rejects.toThrow('redirect:/app/estate-a/real-estate/settings?error=invalid');
    expect(mocks.settingsSet).not.toHaveBeenCalled();
  });
});
