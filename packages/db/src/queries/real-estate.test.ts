import { beforeEach, describe, expect, it, vi } from 'vitest';
import { drizzle } from 'drizzle-orm/pg-proxy';
import { recordTableQualified } from '../test-support/sql.js';
import { getTableConfig } from 'drizzle-orm/pg-core';
import type { HubDb } from '../client.js';
import {
  realEstateProperty,
  realEstateProspect,
  realEstateVisit,
  realEstateOffer,
  realEstateOperation,
} from '../schema/real-estate.js';
import {
  listRealEstateProperties,
  getRealEstateProperty,
  getRealEstatePropertyForUpdate,
  createRealEstateProperty,
  updateRealEstateProperty,
  listRealEstateProspects,
  getRealEstateProspect,
  getRealEstateProspectForUpdate,
  createRealEstateProspect,
  updateRealEstateProspect,
  listRealEstateVisits,
  getRealEstateVisit,
  getRealEstateVisitForUpdate,
  createRealEstateVisit,
  updateRealEstateVisit,
  listRealEstateOffers,
  getRealEstateOffer,
  getRealEstateOfferForUpdate,
  createRealEstateOffer,
  updateRealEstateOffer,
  listRealEstateOperations,
  getRealEstateOperation,
  getRealEstateOperationForUpdate,
  createRealEstateOperation,
  updateRealEstateOperation,
  getRealEstateSettings,
  setRealEstateCurrency,
  listRealEstatePropertyOptions,
  listRealEstateOfferOptions,
} from './real-estate.js';
const TENANT = '53a0de85-6a8d-4675-9f00-4bc7ad91113c';
const ID = 'abca1bde-5c8b-41f2-a577-577d690f4260';
const PROPERTY = 'c07129b3-6c97-41b6-a266-c6f42a425651';
const CONTACT = '306f0a5e-405e-4991-ae83-bbf006d51058';
const DATE = '2026-11-29T12:00:00Z';
let rows: unknown[][] = [];
const execute = vi
  .fn<(query: string, params: unknown[]) => Promise<{ rows: unknown[][] }>>()
  .mockImplementation(async () => ({ rows }));
const db = drizzle(recordTableQualified(execute)) as unknown as HubDb;
beforeEach(() => {
  rows = [];
  execute.mockClear();
});

describe('Property explicit tenant scope', () => {
  const record = [ID, TENANT, 'Title', null, null, null, null, null, null, null, DATE, DATE];
  it('lists a stable page for the specified company', async () => {
    rows = [record];
    await expect(
      listRealEstateProperties(db, TENANT, { limit: 10, offset: 20 }),
    ).resolves.toHaveLength(1);
    const [query, params] = execute.mock.calls[0]!;
    expect(query).toContain('"real_estate_property"."tenant_id" = $1');
    expect(query).toContain(
      'order by "real_estate_property"."created_at" desc, "real_estate_property"."id" desc',
    );
    expect(params).toEqual([TENANT, 10, 20]);
  });
  it('gets and locks only records from that company', async () => {
    rows = [record];
    await expect(getRealEstateProperty(db, TENANT, ID)).resolves.toMatchObject({
      id: ID,
      tenantId: TENANT,
    });
    expect(execute.mock.calls[0]![1]).toEqual([TENANT, ID, 1]);
    await getRealEstatePropertyForUpdate(db, TENANT, ID);
    expect(execute.mock.calls[1]![0]).toContain('for update');
    expect(execute.mock.calls[1]![1]).toEqual([TENANT, ID, 1]);
  });
  it('returns null for an invisible record or update', async () => {
    await expect(getRealEstateProperty(db, TENANT, ID)).resolves.toBeNull();
    await expect(updateRealEstateProperty(db, TENANT, ID, { notes: null })).resolves.toBeNull();
    const [query, params] = execute.mock.calls[1]!;
    expect(query).toContain('"real_estate_property"."tenant_id" =');
    expect(query).toContain('"real_estate_property"."id" =');
    expect(params).toContain(TENANT);
    expect(params).toContain(ID);
  });
  it('ignores immutable runtime fields and preserves explicitly cleared notes', async () => {
    rows = [record];
    await updateRealEstateProperty(db, TENANT, ID, {
      notes: null,
      tenantId: 'forged',
      id: 'forged',
    } as { notes: null });
    const [query, params] = execute.mock.calls[0]!;
    expect(query.split(' where ')[0]).not.toContain('"tenant_id" =');
    expect(params).toContain(null);
    expect(params).not.toContain('forged');
  });
  it('rejects invalid pagination before SQL', async () => {
    await expect(listRealEstateProperties(db, TENANT, { limit: 101 })).rejects.toBeInstanceOf(
      RangeError,
    );
    expect(execute).not.toHaveBeenCalled();
  });
  it('writes a new record and rejects an empty returning result', async () => {
    rows = [record];
    await expect(
      createRealEstateProperty(db, {
        tenantId: TENANT,
        title: 'Title',
        priceMinor: '12345678901234567890',
        currency: 'EUR',
      }),
    ).resolves.toMatchObject({ id: ID, tenantId: TENANT });
    expect(execute.mock.calls[0]![0]).toContain('insert into "hub"."real_estate_property"');
    expect(execute.mock.calls[0]![1]).toContain(TENANT);
    rows = [];
    await expect(
      createRealEstateProperty(db, {
        tenantId: TENANT,
        title: 'Title',
        priceMinor: '12345678901234567890',
        currency: 'EUR',
      }),
    ).rejects.toThrow('no row returned');
  });
});

describe('Prospect explicit tenant scope', () => {
  const record = [ID, TENANT, CONTACT, null, null, null, null, null, null, null, DATE, DATE];
  it('lists a stable page for the specified company', async () => {
    rows = [record];
    await expect(
      listRealEstateProspects(db, TENANT, { limit: 10, offset: 20 }),
    ).resolves.toHaveLength(1);
    const [query, params] = execute.mock.calls[0]!;
    expect(query).toContain('"real_estate_prospect"."tenant_id" = $1');
    expect(query).toContain(
      'order by "real_estate_prospect"."created_at" desc, "real_estate_prospect"."id" desc',
    );
    expect(params).toEqual([TENANT, 10, 20]);
  });
  it('gets and locks only records from that company', async () => {
    rows = [record];
    await expect(getRealEstateProspect(db, TENANT, ID)).resolves.toMatchObject({
      id: ID,
      tenantId: TENANT,
    });
    expect(execute.mock.calls[0]![1]).toEqual([TENANT, ID, 1]);
    await getRealEstateProspectForUpdate(db, TENANT, ID);
    expect(execute.mock.calls[1]![0]).toContain('for update');
    expect(execute.mock.calls[1]![1]).toEqual([TENANT, ID, 1]);
  });
  it('returns null for an invisible record or update', async () => {
    await expect(getRealEstateProspect(db, TENANT, ID)).resolves.toBeNull();
    await expect(updateRealEstateProspect(db, TENANT, ID, { notes: null })).resolves.toBeNull();
    const [query, params] = execute.mock.calls[1]!;
    expect(query).toContain('"real_estate_prospect"."tenant_id" =');
    expect(query).toContain('"real_estate_prospect"."id" =');
    expect(params).toContain(TENANT);
    expect(params).toContain(ID);
  });
  it('ignores immutable runtime fields and preserves explicitly cleared notes', async () => {
    rows = [record];
    await updateRealEstateProspect(db, TENANT, ID, {
      notes: null,
      tenantId: 'forged',
      id: 'forged',
    } as { notes: null });
    const [query, params] = execute.mock.calls[0]!;
    expect(query.split(' where ')[0]).not.toContain('"tenant_id" =');
    expect(params).toContain(null);
    expect(params).not.toContain('forged');
  });
  it('rejects invalid pagination before SQL', async () => {
    await expect(listRealEstateProspects(db, TENANT, { limit: 101 })).rejects.toBeInstanceOf(
      RangeError,
    );
    expect(execute).not.toHaveBeenCalled();
  });
  it('writes a new record and rejects an empty returning result', async () => {
    rows = [record];
    await expect(
      createRealEstateProspect(db, {
        tenantId: TENANT,
        contactId: CONTACT,
        budgetMinMinor: '1',
        budgetMaxMinor: '12345678901234567890',
        currency: 'EUR',
      }),
    ).resolves.toMatchObject({ id: ID, tenantId: TENANT });
    expect(execute.mock.calls[0]![0]).toContain('insert into "hub"."real_estate_prospect"');
    expect(execute.mock.calls[0]![1]).toContain(TENANT);
    rows = [];
    await expect(
      createRealEstateProspect(db, {
        tenantId: TENANT,
        contactId: CONTACT,
        budgetMinMinor: '1',
        budgetMaxMinor: '12345678901234567890',
        currency: 'EUR',
      }),
    ).rejects.toThrow('no row returned');
  });
});

describe('Visit explicit tenant scope', () => {
  const record = [ID, TENANT, PROPERTY, CONTACT, DATE, null, DATE, DATE];
  it('lists a stable page for the specified company', async () => {
    rows = [record];
    await expect(listRealEstateVisits(db, TENANT, { limit: 10, offset: 20 })).resolves.toHaveLength(
      1,
    );
    const [query, params] = execute.mock.calls[0]!;
    expect(query).toContain('"real_estate_visit"."tenant_id" = $1');
    expect(query).toContain(
      'order by "real_estate_visit"."created_at" desc, "real_estate_visit"."id" desc',
    );
    expect(params).toEqual([TENANT, 10, 20]);
  });
  it('gets and locks only records from that company', async () => {
    rows = [record];
    await expect(getRealEstateVisit(db, TENANT, ID)).resolves.toMatchObject({
      id: ID,
      tenantId: TENANT,
    });
    expect(execute.mock.calls[0]![1]).toEqual([TENANT, ID, 1]);
    await getRealEstateVisitForUpdate(db, TENANT, ID);
    expect(execute.mock.calls[1]![0]).toContain('for update');
    expect(execute.mock.calls[1]![1]).toEqual([TENANT, ID, 1]);
  });
  it('returns null for an invisible record or update', async () => {
    await expect(getRealEstateVisit(db, TENANT, ID)).resolves.toBeNull();
    await expect(updateRealEstateVisit(db, TENANT, ID, { notes: null })).resolves.toBeNull();
    const [query, params] = execute.mock.calls[1]!;
    expect(query).toContain('"real_estate_visit"."tenant_id" =');
    expect(query).toContain('"real_estate_visit"."id" =');
    expect(params).toContain(TENANT);
    expect(params).toContain(ID);
  });
  it('ignores immutable runtime fields and preserves explicitly cleared notes', async () => {
    rows = [record];
    await updateRealEstateVisit(db, TENANT, ID, {
      notes: null,
      tenantId: 'forged',
      id: 'forged',
    } as { notes: null });
    const [query, params] = execute.mock.calls[0]!;
    expect(query.split(' where ')[0]).not.toContain('"tenant_id" =');
    expect(params).toContain(null);
    expect(params).not.toContain('forged');
  });
  it('rejects invalid pagination before SQL', async () => {
    await expect(listRealEstateVisits(db, TENANT, { limit: 101 })).rejects.toBeInstanceOf(
      RangeError,
    );
    expect(execute).not.toHaveBeenCalled();
  });
  it('writes a new record and rejects an empty returning result', async () => {
    rows = [record];
    await expect(
      createRealEstateVisit(db, {
        tenantId: TENANT,
        propertyId: PROPERTY,
        contactId: CONTACT,
        startsAt: new Date(DATE),
      }),
    ).resolves.toMatchObject({ id: ID, tenantId: TENANT });
    expect(execute.mock.calls[0]![0]).toContain('insert into "hub"."real_estate_visit"');
    expect(execute.mock.calls[0]![1]).toContain(TENANT);
    rows = [];
    await expect(
      createRealEstateVisit(db, {
        tenantId: TENANT,
        propertyId: PROPERTY,
        contactId: CONTACT,
        startsAt: new Date(DATE),
      }),
    ).rejects.toThrow('no row returned');
  });
});

describe('Offer explicit tenant scope', () => {
  const record = [
    ID,
    TENANT,
    PROPERTY,
    CONTACT,
    '12345678901234567890',
    'EUR',
    'registered',
    null,
    DATE,
    DATE,
  ];
  it('lists a stable page for the specified company', async () => {
    rows = [record];
    await expect(listRealEstateOffers(db, TENANT, { limit: 10, offset: 20 })).resolves.toHaveLength(
      1,
    );
    const [query, params] = execute.mock.calls[0]!;
    expect(query).toContain('"real_estate_offer"."tenant_id" = $1');
    expect(query).toContain(
      'order by "real_estate_offer"."created_at" desc, "real_estate_offer"."id" desc',
    );
    expect(params).toEqual([TENANT, 10, 20]);
  });
  it('gets and locks only records from that company', async () => {
    rows = [record];
    await expect(getRealEstateOffer(db, TENANT, ID)).resolves.toMatchObject({
      id: ID,
      tenantId: TENANT,
    });
    expect(execute.mock.calls[0]![1]).toEqual([TENANT, ID, 1]);
    await getRealEstateOfferForUpdate(db, TENANT, ID);
    expect(execute.mock.calls[1]![0]).toContain('for update');
    expect(execute.mock.calls[1]![1]).toEqual([TENANT, ID, 1]);
  });
  it('returns null for an invisible record or update', async () => {
    await expect(getRealEstateOffer(db, TENANT, ID)).resolves.toBeNull();
    await expect(updateRealEstateOffer(db, TENANT, ID, { notes: null })).resolves.toBeNull();
    const [query, params] = execute.mock.calls[1]!;
    expect(query).toContain('"real_estate_offer"."tenant_id" =');
    expect(query).toContain('"real_estate_offer"."id" =');
    expect(params).toContain(TENANT);
    expect(params).toContain(ID);
  });
  it('ignores immutable runtime fields and preserves explicitly cleared notes', async () => {
    rows = [record];
    await updateRealEstateOffer(db, TENANT, ID, {
      notes: null,
      tenantId: 'forged',
      id: 'forged',
    } as { notes: null });
    const [query, params] = execute.mock.calls[0]!;
    expect(query.split(' where ')[0]).not.toContain('"tenant_id" =');
    expect(params).toContain(null);
    expect(params).not.toContain('forged');
  });
  it('rejects invalid pagination before SQL', async () => {
    await expect(listRealEstateOffers(db, TENANT, { limit: 101 })).rejects.toBeInstanceOf(
      RangeError,
    );
    expect(execute).not.toHaveBeenCalled();
  });
  it('writes a new record and rejects an empty returning result', async () => {
    rows = [record];
    await expect(
      createRealEstateOffer(db, {
        tenantId: TENANT,
        propertyId: PROPERTY,
        contactId: CONTACT,
        amountMinor: '12345678901234567890',
        currency: 'EUR',
        status: 'registered',
      }),
    ).resolves.toMatchObject({ id: ID, tenantId: TENANT });
    expect(execute.mock.calls[0]![0]).toContain('insert into "hub"."real_estate_offer"');
    expect(execute.mock.calls[0]![1]).toContain(TENANT);
    rows = [];
    await expect(
      createRealEstateOffer(db, {
        tenantId: TENANT,
        propertyId: PROPERTY,
        contactId: CONTACT,
        amountMinor: '12345678901234567890',
        currency: 'EUR',
        status: 'registered',
      }),
    ).rejects.toThrow('no row returned');
  });
});

describe('Operation explicit tenant scope', () => {
  const record = [ID, TENANT, PROPERTY, null, null, 'open', null, DATE, DATE];
  it('lists a stable page for the specified company', async () => {
    rows = [record];
    await expect(
      listRealEstateOperations(db, TENANT, { limit: 10, offset: 20 }),
    ).resolves.toHaveLength(1);
    const [query, params] = execute.mock.calls[0]!;
    expect(query).toContain('"real_estate_operation"."tenant_id" = $1');
    expect(query).toContain(
      'order by "real_estate_operation"."created_at" desc, "real_estate_operation"."id" desc',
    );
    expect(params).toEqual([TENANT, 10, 20]);
  });
  it('gets and locks only records from that company', async () => {
    rows = [record];
    await expect(getRealEstateOperation(db, TENANT, ID)).resolves.toMatchObject({
      id: ID,
      tenantId: TENANT,
    });
    expect(execute.mock.calls[0]![1]).toEqual([TENANT, ID, 1]);
    await getRealEstateOperationForUpdate(db, TENANT, ID);
    expect(execute.mock.calls[1]![0]).toContain('for update');
    expect(execute.mock.calls[1]![1]).toEqual([TENANT, ID, 1]);
  });
  it('returns null for an invisible record or update', async () => {
    await expect(getRealEstateOperation(db, TENANT, ID)).resolves.toBeNull();
    await expect(updateRealEstateOperation(db, TENANT, ID, { notes: null })).resolves.toBeNull();
    const [query, params] = execute.mock.calls[1]!;
    expect(query).toContain('"real_estate_operation"."tenant_id" =');
    expect(query).toContain('"real_estate_operation"."id" =');
    expect(params).toContain(TENANT);
    expect(params).toContain(ID);
  });
  it('ignores immutable runtime fields and preserves explicitly cleared notes', async () => {
    rows = [record];
    await updateRealEstateOperation(db, TENANT, ID, {
      notes: null,
      tenantId: 'forged',
      id: 'forged',
    } as { notes: null });
    const [query, params] = execute.mock.calls[0]!;
    expect(query.split(' where ')[0]).not.toContain('"tenant_id" =');
    expect(params).toContain(null);
    expect(params).not.toContain('forged');
  });
  it('rejects invalid pagination before SQL', async () => {
    await expect(listRealEstateOperations(db, TENANT, { limit: 101 })).rejects.toBeInstanceOf(
      RangeError,
    );
    expect(execute).not.toHaveBeenCalled();
  });
  it('writes a new record and rejects an empty returning result', async () => {
    rows = [record];
    await expect(
      createRealEstateOperation(db, { tenantId: TENANT, propertyId: PROPERTY, status: 'open' }),
    ).resolves.toMatchObject({ id: ID, tenantId: TENANT });
    expect(execute.mock.calls[0]![0]).toContain('insert into "hub"."real_estate_operation"');
    expect(execute.mock.calls[0]![1]).toContain(TENANT);
    rows = [];
    await expect(
      createRealEstateOperation(db, { tenantId: TENANT, propertyId: PROPERTY, status: 'open' }),
    ).rejects.toThrow('no row returned');
  });
});

describe('Property matching and exact money', () => {
  it('compares exact minor-unit parameters only with the specified currency', async () => {
    await listRealEstateProperties(db, TENANT, {
      currency: 'EUR',
      minPriceMinor: '9007199254740993',
      maxPriceMinor: '12345678901234567890',
      location: '100% Town',
      propertyType: 'Flat',
      minBedrooms: 2,
    });
    const [query, params] = execute.mock.calls[0]!;
    expect(query).toContain('"real_estate_property"."currency" =');
    expect(query).toContain('"real_estate_property"."price_minor"::numeric >=');
    expect(query).toContain('"real_estate_property"."price_minor"::numeric <=');
    expect(params).toContain('EUR');
    expect(params).toContain('9007199254740993');
    expect(params).toContain('12345678901234567890');
    expect(params).toContain('%100\\% Town%');
    expect(params).toContain(2);
  });
  it('rejects monetary matching without currency or with fractional minor units', async () => {
    await expect(listRealEstateProperties(db, TENANT, { minPriceMinor: '10' })).rejects.toThrow(
      'Currency',
    );
    await expect(
      listRealEstateProperties(db, TENANT, { currency: 'EUR', minPriceMinor: '1.5' }),
    ).rejects.toThrow('minor-unit');
    expect(execute).not.toHaveBeenCalled();
  });
  it('changes currency settings without updating stored property prices or offers', async () => {
    rows = [[TENANT, 'JPY', DATE]];
    await expect(setRealEstateCurrency(db, TENANT, 'JPY')).resolves.toMatchObject({
      currency: 'JPY',
    });
    expect(execute.mock.calls[0]![0]).toContain('insert into "hub"."real_estate_settings"');
    expect(execute.mock.calls[0]![0]).not.toContain('"real_estate_property"');
    rows = [];
    await expect(getRealEstateSettings(db, TENANT)).resolves.toBeNull();
  });
  it('returns complete property and per-property offer options with tenant scope', async () => {
    rows = [[ID, 'Property']];
    await expect(listRealEstatePropertyOptions(db, TENANT)).resolves.toEqual([
      { id: ID, title: 'Property' },
    ]);
    expect(execute.mock.calls[0]![0]).not.toContain('limit');
    rows = [[ID, PROPERTY, CONTACT, '9007199254740993', 'EUR', 'registered']];
    await expect(listRealEstateOfferOptions(db, TENANT, PROPERTY)).resolves.toMatchObject([
      { amountMinor: '9007199254740993' },
    ]);
    expect(execute.mock.calls[1]![1]).toEqual([TENANT, PROPERTY]);
  });
});

describe('Real estate tenant-bound relationships', () => {
  it.each([
    [realEstateProperty, 'real_estate_property_owner_tenant_fk', ['owner_contact_id', 'tenant_id']],
    [realEstateProspect, 'real_estate_prospect_contact_tenant_fk', ['contact_id', 'tenant_id']],
    [realEstateVisit, 'real_estate_visit_property_tenant_fk', ['property_id', 'tenant_id']],
    [realEstateOffer, 'real_estate_offer_contact_tenant_fk', ['contact_id', 'tenant_id']],
    [
      realEstateOperation,
      'real_estate_operation_offer_property_tenant_fk',
      ['offer_id', 'tenant_id', 'property_id'],
    ],
  ] as const)('keeps %s associations in the same tenant', (table, constraint, columns) => {
    const key = getTableConfig(table).foreignKeys.find(
      (candidate) => candidate.getName() === constraint,
    )!;
    expect(key.reference().columns.map((column) => column.name)).toEqual(columns);
    expect(key.reference().foreignColumns.map((column) => column.name)).toContain('tenant_id');
  });
});
