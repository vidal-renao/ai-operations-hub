import { randomUUID } from 'node:crypto';
import { auditLog, getServiceDb } from '@hub/db';
import { beforeAll, describe, expect, it } from 'vitest';
import { crmRouter } from './crm';
import { hotelCrmRouter } from './hotel-crm';
import { mspCrmRouter } from './msp-crm';
import { mspServiceRouter } from './msp-service';
import { realEstateCrmRouter } from './real-estate-crm';

const msp = { tenantSlug: 'novatech-msp' };
const realEstate = { tenantSlug: 'horizon-realty' };
const hotel = { tenantSlug: 'grand-vista-hotel' };
const run = process.env.HUB_CRM_REHEARSAL === '1';
const actorId = randomUUID();

function context(tenantSlug: string, userPermissions = ['crm.record.manage']) {
  return { tenantSlug, actorId, userPermissions };
}

async function expectAudit(entityId: string, entityType: string) {
  const rows = await getServiceDb().select().from(auditLog);
  expect(rows).toContainEqual(expect.objectContaining({ actorId, entityId, entityType }));
}

describe.skipIf(!run)('CRM rehearsal against PostgreSQL 17', () => {
  beforeAll(() => {
    for (const variable of ['DATABASE_URL', 'DATABASE_SERVICE_URL']) {
      const url = new URL(process.env[variable] ?? '');
      expect(url.hostname).toBe('127.0.0.1');
      expect(url.pathname).toBe('/hub_crm_rehearsal');
      if (variable === 'DATABASE_URL') expect(url.username).toBe('hub_crm_runtime');
    }
  });

  it('enforces tenant and view/manage permissions on common CRM records', async () => {
    const owner = crmRouter.createCaller(context(msp.tenantSlug));
    const reader = crmRouter.createCaller(context(msp.tenantSlug, ['crm.record.view']));
    const foreign = crmRouter.createCaller(context(hotel.tenantSlug));
    const account = await owner.accounts.create({ ...msp, name: 'Synthetic company' });
    const contact = await owner.contacts.create({ ...msp, firstName: 'Synthetic', lastName: 'Contact', accountId: account.id });
    expect(await reader.contacts.get({ ...msp, id: contact.id })).toMatchObject({ accountId: account.id });
    await expect(reader.accounts.update({ ...msp, id: account.id, name: 'Denied' })).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(foreign.accounts.get({ ...hotel, id: account.id })).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(foreign.accounts.get({ ...msp, id: account.id })).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(foreign.contacts.create({ ...hotel, firstName: 'Denied', lastName: 'Contact', accountId: account.id })).rejects.toMatchObject({ code: 'BAD_REQUEST' });
  });

  it('keeps deployed CRM writes readable through the sector contract', async () => {
    const calls = crmRouter.createCaller(context(msp.tenantSlug));
    const account = await calls.createAccount({ ...msp, name: `Legacy account ${randomUUID()}` });
    const contact = await calls.createContact({
      ...msp, firstName: 'Legacy', lastName: 'Contact', accountId: account.id,
    });
    const deal = await calls.createDeal({
      ...msp, title: `Legacy deal ${randomUUID()}`, accountId: account.id,
      contactId: contact.id, stage: 'lead', amount: '125.50', currency: 'CHF',
    });
    expect(await calls.contacts.get({ ...msp, id: contact.id })).toMatchObject({
      accountId: account.id, firstName: 'Legacy', lastName: 'Contact', name: 'Legacy Contact',
    });
    expect(await calls.deals.get({ ...msp, id: deal.id })).toMatchObject({
      accountId: account.id, contactId: contact.id, stage: 'lead', amount: '125.50', currency: 'CHF',
    });
  });

  it('persists MSP contracts, exact quotes, assets and maintenance', async () => {
    const crm = crmRouter.createCaller(context(msp.tenantSlug));
    const calls = mspCrmRouter.createCaller(context(msp.tenantSlug));
    const service = mspServiceRouter.createCaller(context(msp.tenantSlug, ['crm.record.manage', 'itsm.asset.manage']));
    const crmOnly = mspServiceRouter.createCaller(context(msp.tenantSlug));
    const account = await crm.accounts.create({ ...msp, name: 'Synthetic MSP customer' });
    await calls.settings.setCurrency({ ...msp, currency: 'CHF' });
    const contract = await calls.contracts.create({
      ...msp, accountId: account.id, title: 'Support agreement', slaMode: 'continuous', responseHighMinutes: 60,
    });
    expect(await calls.contracts.get({ ...msp, id: contract.id })).toMatchObject({ responseHighMinutes: 60 });
    const quote = await calls.quotes.create({
      ...msp, accountId: account.id, title: 'Support quote', expectedCurrency: 'CHF',
      pricingMode: 'lines', lines: [{ description: 'Support', quantity: '2.5', unitPriceMinor: '120' }],
    });
    expect(quote).toMatchObject({ currency: 'CHF', totalMinor: '300' });
    await expect(crmOnly.assets.create({
      ...msp, accountId: account.id, name: 'Denied asset', type: 'server',
    })).rejects.toMatchObject({ code: 'FORBIDDEN' });
    const asset = await service.assets.create({ ...msp, accountId: account.id, name: 'Synthetic server', type: 'server' });
    const maintenance = await service.maintenance.create({
      ...msp, assetId: asset.id, title: 'Synthetic service', scheduledAt: '2030-02-10T10:00:00Z',
    });
    expect(await service.maintenance.list({ ...msp, assetId: asset.id }))
      .toContainEqual(expect.objectContaining({ id: maintenance.id }));
    await expectAudit(maintenance.id, 'msp_maintenance');
  });

  it('persists real-estate properties, prospects, visits, offers and operations', async () => {
    const crm = crmRouter.createCaller(context(realEstate.tenantSlug));
    const calls = realEstateCrmRouter.createCaller(context(realEstate.tenantSlug));
    const contact = await crm.contacts.create({ ...realEstate, firstName: 'Synthetic', lastName: 'Buyer' });
    await calls.settings.setCurrency({ ...realEstate, currency: 'CHF' });
    const property = await calls.properties.create({
      ...realEstate, title: 'Synthetic property', address: 'Basel', propertyType: 'flat',
      priceMinor: '500000', expectedCurrency: 'CHF',
    });
    const prospect = await calls.prospects.create({
      ...realEstate, contactId: contact.id, propertyType: 'flat', budgetMaxMinor: '600000', expectedCurrency: 'CHF',
    });
    expect(await calls.properties.match({ ...realEstate, prospectId: prospect.id }))
      .toContainEqual(expect.objectContaining({ id: property.id }));
    const visit = await calls.visits.create({
      ...realEstate, propertyId: property.id, contactId: contact.id, startsAt: '2030-02-10T10:00:00Z',
    });
    expect(await calls.visits.get({ ...realEstate, id: visit.id })).toMatchObject({ propertyId: property.id });
    const offer = await calls.offers.create({
      ...realEstate, propertyId: property.id, contactId: contact.id, amountMinor: '490000', expectedCurrency: 'CHF',
    });
    const operation = await calls.operations.create({
      ...realEstate, propertyId: property.id, contactId: contact.id, offerId: offer.id,
    });
    expect(await calls.operations.get({ ...realEstate, id: operation.id })).toMatchObject({ offerId: offer.id });
    await expectAudit(offer.id, 'real_estate_offer');
  });

  it('persists hotel guests and nightly quotes and blocks overlapping reservations', async () => {
    const crm = crmRouter.createCaller(context(hotel.tenantSlug));
    const calls = hotelCrmRouter.createCaller(context(hotel.tenantSlug));
    const contact = await crm.contacts.create({ ...hotel, firstName: 'Synthetic', lastName: 'Guest' });
    await calls.settings.set({ ...hotel, pendingBlocksRoom: true, currency: 'CHF' });
    const guest = await calls.guests.create({ ...hotel, contactId: contact.id });
    const room = await calls.rooms.create({ ...hotel, label: randomUUID(), roomType: 'Double' });
    const dates = { checkIn: '2030-02-10', checkOut: '2030-02-13' };
    const reservation = await calls.reservations.create({
      ...hotel, ...dates, title: 'Synthetic stay', guestId: guest.id, roomId: room.id, status: 'confirmed',
    });
    expect(await calls.reservations.quote({
      ...hotel, id: reservation.id, pricingMode: 'nightly', nightlyRateMinor: '15000', expectedCurrency: 'CHF',
    })).toMatchObject({ currency: 'CHF', totalMinor: '45000' });
    await expect(calls.reservations.create({
      ...hotel, ...dates, title: 'Overlapping stay', guestId: guest.id, roomId: room.id, status: 'pending',
    })).rejects.toMatchObject({ code: 'CONFLICT' });
    await expectAudit(reservation.id, 'hotel_reservation');
  });
});
