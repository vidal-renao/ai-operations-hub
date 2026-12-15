import { TRPCError } from '@trpc/server';
import { z } from 'zod';
import {
  audit,
  withTenant,
  getOrganizationBySlug,
  getCrmContact,
  getRealEstateSettings,
  getRealEstateSettingsForUpdate,
  setRealEstateCurrency,
  listRealEstatePropertyOptions,
  listRealEstateOfferOptions,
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
} from '@hub/db';
import type {
  HubDb,
  RealEstateListFilters,
  RealEstatePropertyFilters,
  RealEstateOfferFilters,
  RealEstateOperationFilters,
  UpdateRealEstatePropertyData,
  UpdateRealEstateProspectData,
  UpdateRealEstateVisitData,
  UpdateRealEstateOfferData,
  UpdateRealEstateOperationData,
} from '@hub/db';
import { currencyMinorDigits, parseMinorUnits } from '@/lib/msp-money';
import { strictPermissionProcedure, router } from '../trpc';

const Tenant = z.object({ tenantSlug: z.string().min(1) });
const Id = Tenant.extend({ id: z.string().uuid() });
const List = Tenant.extend({
  query: z.string().trim().max(1000).optional(),
  limit: z.number().int().min(1).max(100).default(50),
  offset: z.number().int().min(0).default(0),
});
const Minor = z.string().regex(/^(0|[1-9][0-9]{0,19})$/);
const Notes = z.string().max(10_000).nullable().optional();
const Link = z.string().uuid().nullable().optional();
const ShortText = z.string().trim().max(1000).nullable().optional();
const Currency = z.string().regex(/^[A-Z]{3}$/);
const IsoDate = z.string().datetime({ offset: true });
const Timestamp = z.date().transform((date) => date.toISOString());
const OfferStatus = z.enum(['registered', 'accepted', 'rejected']);
const OperationStatus = z.enum(['open', 'closed', 'cancelled']);
const PropertyFields = z.object({
  title: z.string().trim().min(1).max(255),
  address: ShortText,
  propertyType: ShortText,
  bedrooms: z.number().int().min(0).max(2_147_483_647).nullable().optional(),
  notes: Notes,
  ownerContactId: Link,
  priceMinor: Minor.nullable().optional(),
  expectedCurrency: Currency.optional(),
});
const ProspectFields = z.object({
  contactId: z.string().uuid(),
  location: ShortText,
  propertyType: ShortText,
  minBedrooms: z.number().int().min(0).max(2_147_483_647).nullable().optional(),
  budgetMinMinor: Minor.nullable().optional(),
  budgetMaxMinor: Minor.nullable().optional(),
  expectedCurrency: Currency.optional(),
  notes: Notes,
});
const VisitFields = z.object({
  propertyId: z.string().uuid(),
  contactId: z.string().uuid(),
  startsAt: IsoDate,
  notes: Notes,
});
const OfferFields = z.object({
  propertyId: z.string().uuid(),
  contactId: z.string().uuid(),
  amountMinor: Minor,
  expectedCurrency: Currency.optional(),
  status: OfferStatus.optional(),
  notes: Notes,
});
const OperationFields = z.object({
  propertyId: z.string().uuid(),
  contactId: Link,
  offerId: Link,
  status: OperationStatus.optional(),
  notes: Notes,
});
const PropertyOutput = z.object({
  id: z.string().uuid(),
  title: z.string(),
  address: z.string().nullable(),
  propertyType: z.string().nullable(),
  bedrooms: z.number().nullable(),
  notes: z.string().nullable(),
  ownerContactId: z.string().uuid().nullable(),
  priceMinor: Minor.nullable(),
  currency: Currency.nullable(),
  createdAt: Timestamp,
  updatedAt: Timestamp,
});
const ProspectOutput = z.object({
  id: z.string().uuid(),
  contactId: z.string().uuid(),
  location: z.string().nullable(),
  propertyType: z.string().nullable(),
  minBedrooms: z.number().nullable(),
  budgetMinMinor: Minor.nullable(),
  budgetMaxMinor: Minor.nullable(),
  currency: Currency.nullable(),
  notes: z.string().nullable(),
  createdAt: Timestamp,
  updatedAt: Timestamp,
});
const VisitOutput = z.object({
  id: z.string().uuid(),
  propertyId: z.string().uuid(),
  contactId: z.string().uuid(),
  startsAt: Timestamp,
  notes: z.string().nullable(),
  createdAt: Timestamp,
  updatedAt: Timestamp,
});
const OfferOutput = z.object({
  id: z.string().uuid(),
  propertyId: z.string().uuid(),
  contactId: z.string().uuid(),
  amountMinor: Minor,
  currency: Currency,
  status: OfferStatus,
  notes: z.string().nullable(),
  createdAt: Timestamp,
  updatedAt: Timestamp,
});
const OperationOutput = z.object({
  id: z.string().uuid(),
  propertyId: z.string().uuid(),
  contactId: z.string().uuid().nullable(),
  offerId: z.string().uuid().nullable(),
  status: OperationStatus,
  notes: z.string().nullable(),
  createdAt: Timestamp,
  updatedAt: Timestamp,
});

async function tenantId(slug: string): Promise<string> {
  const organization = await getOrganizationBySlug(slug);
  if (!organization?.activeModules.includes('real_estate'))
    throw new TRPCError({ code: 'NOT_FOUND', message: 'Real estate module not available' });
  return organization.id;
}
function listFilters(input: z.infer<typeof List>): RealEstateListFilters {
  const filters: RealEstateListFilters = { limit: input.limit, offset: input.offset };
  if (input.query !== undefined) filters.query = input.query;
  return filters;
}
function supportedCurrency(currency: string): string {
  try {
    currencyMinorDigits(currency);
  } catch {
    throw new TRPCError({
      code: 'BAD_REQUEST',
      message: 'Unsupported currency or minor-unit scale',
    });
  }
  return currency;
}
async function configuredCurrency(db: HubDb, tenant: string): Promise<string> {
  const settings = await getRealEstateSettingsForUpdate(db, tenant);
  if (!settings)
    throw new TRPCError({
      code: 'PRECONDITION_FAILED',
      message: 'Configure agency currency first',
    });
  return supportedCurrency(settings.currency);
}
function confirmCurrency(actual: string, expected: string | undefined): void {
  if (expected === undefined)
    throw new TRPCError({ code: 'BAD_REQUEST', message: 'Currency confirmation required' });
  supportedCurrency(expected);
  if (actual !== expected)
    throw new TRPCError({
      code: 'CONFLICT',
      message: 'Currency changed; review the amount before saving',
    });
}
async function amountCurrency(
  db: HubDb,
  tenant: string,
  existing: string | null,
  hasAmount: boolean,
  expected: string | undefined,
): Promise<string | null> {
  if (!hasAmount) return null;
  const actual = existing ? supportedCurrency(existing) : await configuredCurrency(db, tenant);
  confirmCurrency(actual, expected);
  return actual;
}
function budgetRange(min: string | null, max: string | null): void {
  if (min !== null && max !== null && parseMinorUnits(min) > parseMinorUnits(max)) {
    throw new TRPCError({ code: 'BAD_REQUEST', message: 'Minimum budget exceeds maximum budget' });
  }
}
async function contactExists(
  db: HubDb,
  tenant: string,
  id: string | null | undefined,
): Promise<void> {
  if (id && !(await getCrmContact(db, tenant, id)))
    throw new TRPCError({ code: 'BAD_REQUEST', message: 'Invalid associated contact' });
}
async function propertyExists(db: HubDb, tenant: string, id: string): Promise<void> {
  if (!(await getRealEstateProperty(db, tenant, id)))
    throw new TRPCError({ code: 'BAD_REQUEST', message: 'Invalid associated property' });
}
async function offerExists(
  db: HubDb,
  tenant: string,
  id: string | null | undefined,
  propertyId: string,
): Promise<void> {
  if (!id) return;
  const offer = await getRealEstateOffer(db, tenant, id);
  if (!offer || offer.propertyId !== propertyId)
    throw new TRPCError({
      code: 'BAD_REQUEST',
      message: 'Offer does not belong to the selected property',
    });
}
const UpdatePropertyFields = PropertyFields.partial();
const UpdateProspectFields = ProspectFields.partial();
const UpdateVisitFields = VisitFields.partial();
const UpdateOfferFields = OfferFields.partial();
const UpdateOperationFields = OperationFields.partial();

export const realEstateCrmRouter = router({
  settings: router({
    get: strictPermissionProcedure('crm.record.view')
      .input(Tenant)
      .output(z.object({ currency: Currency }).nullable())
      .query(async ({ input }) => {
        const tenant = await tenantId(input.tenantSlug);
        const settings = await withTenant(tenant, (db) => getRealEstateSettings(db, tenant));
        return settings ? { currency: settings.currency } : null;
      }),
    setCurrency: strictPermissionProcedure('crm.record.manage')
      .input(Tenant.extend({ currency: Currency }))
      .output(z.object({ currency: Currency }))
      .mutation(async ({ input, ctx }) => {
        supportedCurrency(input.currency);
        const tenant = await tenantId(input.tenantSlug);
        return withTenant(tenant, async (db) => {
          const settings = await setRealEstateCurrency(db, tenant, input.currency);
          await audit(db, {
            tenantId: tenant,
            actorId: ctx.actorId,
            action: 'real_estate.currency.set',
            entityType: 'real_estate_settings',
            entityId: tenant,
            payload: { currency: input.currency },
          });
          return { currency: settings.currency };
        });
      }),
  }),
  properties: router({
    list: strictPermissionProcedure('crm.record.view')
      .input(
        List.extend({
          currency: Currency.optional(),
          minPriceMinor: Minor.optional(),
          maxPriceMinor: Minor.optional(),
          location: z.string().trim().max(1000).optional(),
          propertyType: z.string().trim().max(1000).optional(),
          minBedrooms: z.number().int().min(0).max(2_147_483_647).optional(),
        }),
      )
      .output(z.array(PropertyOutput))
      .query(async ({ input }) => {
        const tenant = await tenantId(input.tenantSlug);
        const filters: RealEstatePropertyFilters = listFilters(input);
        if (input.currency !== undefined) filters.currency = supportedCurrency(input.currency);
        if (input.minPriceMinor !== undefined || input.maxPriceMinor !== undefined) {
          if (!input.currency)
            throw new TRPCError({
              code: 'BAD_REQUEST',
              message: 'Currency required for budget search',
            });
          budgetRange(input.minPriceMinor ?? null, input.maxPriceMinor ?? null);
        }
        if (input.minPriceMinor !== undefined) filters.minPriceMinor = input.minPriceMinor;
        if (input.maxPriceMinor !== undefined) filters.maxPriceMinor = input.maxPriceMinor;
        if (input.location !== undefined) filters.location = input.location;
        if (input.propertyType !== undefined) filters.propertyType = input.propertyType;
        if (input.minBedrooms !== undefined) filters.minBedrooms = input.minBedrooms;
        return withTenant(tenant, (db) => listRealEstateProperties(db, tenant, filters));
      }),
    options: strictPermissionProcedure('crm.record.view')
      .input(Tenant)
      .output(z.array(z.object({ id: z.string().uuid(), title: z.string() })))
      .query(async ({ input }) => {
        const tenant = await tenantId(input.tenantSlug);
        return withTenant(tenant, (db) => listRealEstatePropertyOptions(db, tenant));
      }),
    match: strictPermissionProcedure('crm.record.view')
      .input(List.extend({ prospectId: z.string().uuid() }))
      .output(z.array(PropertyOutput))
      .query(async ({ input }) => {
        const tenant = await tenantId(input.tenantSlug);
        return withTenant(tenant, async (db) => {
          const prospect = await getRealEstateProspect(db, tenant, input.prospectId);
          if (!prospect) throw new TRPCError({ code: 'NOT_FOUND', message: 'Prospect not found' });
          const filters: RealEstatePropertyFilters = listFilters(input);
          if (prospect.location) filters.location = prospect.location;
          if (prospect.propertyType) filters.propertyType = prospect.propertyType;
          if (prospect.minBedrooms !== null) filters.minBedrooms = prospect.minBedrooms;
          if (prospect.currency) filters.currency = supportedCurrency(prospect.currency);
          if (prospect.budgetMinMinor !== null) filters.minPriceMinor = prospect.budgetMinMinor;
          if (prospect.budgetMaxMinor !== null) filters.maxPriceMinor = prospect.budgetMaxMinor;
          return listRealEstateProperties(db, tenant, filters);
        });
      }),
    get: strictPermissionProcedure('crm.record.view')
      .input(Id)
      .output(PropertyOutput)
      .query(async ({ input }) => {
        const tenant = await tenantId(input.tenantSlug);
        const record = await withTenant(tenant, (db) =>
          getRealEstateProperty(db, tenant, input.id),
        );
        if (!record) throw new TRPCError({ code: 'NOT_FOUND', message: 'Property not found' });
        return record;
      }),
    create: strictPermissionProcedure('crm.record.manage')
      .input(Tenant.merge(PropertyFields))
      .output(PropertyOutput)
      .mutation(async ({ input, ctx }) => {
        const tenant = await tenantId(input.tenantSlug);
        return withTenant(tenant, async (db) => {
          await contactExists(db, tenant, input.ownerContactId);
          const priceMinor = input.priceMinor ?? null;
          const currency = await amountCurrency(
            db,
            tenant,
            null,
            priceMinor !== null,
            input.expectedCurrency,
          );
          const record = await createRealEstateProperty(db, {
            tenantId: tenant,
            title: input.title,
            address: input.address ?? null,
            propertyType: input.propertyType ?? null,
            bedrooms: input.bedrooms ?? null,
            notes: input.notes ?? null,
            ownerContactId: input.ownerContactId ?? null,
            priceMinor,
            currency,
          });
          await audit(db, {
            tenantId: tenant,
            actorId: ctx.actorId,
            action: 'real_estate.property.create',
            entityType: 'real_estate_property',
            entityId: record.id,
            payload: { fields: Object.keys(input).filter((field) => field !== 'tenantSlug') },
          });
          return record;
        });
      }),
    update: strictPermissionProcedure('crm.record.manage')
      .input(Id.merge(UpdatePropertyFields))
      .output(PropertyOutput)
      .mutation(async ({ input, ctx }) => {
        const tenant = await tenantId(input.tenantSlug);
        return withTenant(tenant, async (db) => {
          const existing = await getRealEstatePropertyForUpdate(db, tenant, input.id);
          if (!existing) throw new TRPCError({ code: 'NOT_FOUND', message: 'Property not found' });
          await contactExists(db, tenant, input.ownerContactId);
          const changes: UpdateRealEstatePropertyData = {};
          if (input.title !== undefined) changes.title = input.title;
          if (input.address !== undefined) changes.address = input.address;
          if (input.propertyType !== undefined) changes.propertyType = input.propertyType;
          if (input.bedrooms !== undefined) changes.bedrooms = input.bedrooms;
          if (input.notes !== undefined) changes.notes = input.notes;
          if (input.ownerContactId !== undefined) changes.ownerContactId = input.ownerContactId;
          if (input.priceMinor !== undefined) {
            changes.priceMinor = input.priceMinor;
            changes.currency = await amountCurrency(
              db,
              tenant,
              existing.currency,
              input.priceMinor !== null,
              input.expectedCurrency,
            );
          }
          const record = await updateRealEstateProperty(db, tenant, input.id, changes);
          if (!record) throw new TRPCError({ code: 'NOT_FOUND', message: 'Property not found' });
          await audit(db, {
            tenantId: tenant,
            actorId: ctx.actorId,
            action: 'real_estate.property.update',
            entityType: 'real_estate_property',
            entityId: record.id,
            payload: { fields: Object.keys(changes) },
          });
          return record;
        });
      }),
  }),
  prospects: router({
    list: strictPermissionProcedure('crm.record.view')
      .input(List)
      .output(z.array(ProspectOutput))
      .query(async ({ input }) => {
        const tenant = await tenantId(input.tenantSlug);
        const filters = listFilters(input);
        return withTenant(tenant, (db) => listRealEstateProspects(db, tenant, filters));
      }),
    get: strictPermissionProcedure('crm.record.view')
      .input(Id)
      .output(ProspectOutput)
      .query(async ({ input }) => {
        const tenant = await tenantId(input.tenantSlug);
        const record = await withTenant(tenant, (db) =>
          getRealEstateProspect(db, tenant, input.id),
        );
        if (!record) throw new TRPCError({ code: 'NOT_FOUND', message: 'Prospect not found' });
        return record;
      }),
    create: strictPermissionProcedure('crm.record.manage')
      .input(Tenant.merge(ProspectFields))
      .output(ProspectOutput)
      .mutation(async ({ input, ctx }) => {
        const tenant = await tenantId(input.tenantSlug);
        return withTenant(tenant, async (db) => {
          await contactExists(db, tenant, input.contactId);
          const min = input.budgetMinMinor ?? null;
          const max = input.budgetMaxMinor ?? null;
          budgetRange(min, max);
          const currency = await amountCurrency(
            db,
            tenant,
            null,
            min !== null || max !== null,
            input.expectedCurrency,
          );
          const record = await createRealEstateProspect(db, {
            tenantId: tenant,
            contactId: input.contactId,
            location: input.location ?? null,
            propertyType: input.propertyType ?? null,
            minBedrooms: input.minBedrooms ?? null,
            budgetMinMinor: min,
            budgetMaxMinor: max,
            currency,
            notes: input.notes ?? null,
          });
          await audit(db, {
            tenantId: tenant,
            actorId: ctx.actorId,
            action: 'real_estate.prospect.create',
            entityType: 'real_estate_prospect',
            entityId: record.id,
            payload: { fields: Object.keys(input).filter((field) => field !== 'tenantSlug') },
          });
          return record;
        });
      }),
    update: strictPermissionProcedure('crm.record.manage')
      .input(Id.merge(UpdateProspectFields))
      .output(ProspectOutput)
      .mutation(async ({ input, ctx }) => {
        const tenant = await tenantId(input.tenantSlug);
        return withTenant(tenant, async (db) => {
          const existing = await getRealEstateProspectForUpdate(db, tenant, input.id);
          if (!existing) throw new TRPCError({ code: 'NOT_FOUND', message: 'Prospect not found' });
          await contactExists(db, tenant, input.contactId);
          const changes: UpdateRealEstateProspectData = {};
          if (input.contactId !== undefined) changes.contactId = input.contactId;
          if (input.location !== undefined) changes.location = input.location;
          if (input.propertyType !== undefined) changes.propertyType = input.propertyType;
          if (input.minBedrooms !== undefined) changes.minBedrooms = input.minBedrooms;
          if (input.notes !== undefined) changes.notes = input.notes;
          if (input.budgetMinMinor !== undefined) changes.budgetMinMinor = input.budgetMinMinor;
          if (input.budgetMaxMinor !== undefined) changes.budgetMaxMinor = input.budgetMaxMinor;
          const min =
            input.budgetMinMinor === undefined ? existing.budgetMinMinor : input.budgetMinMinor;
          const max =
            input.budgetMaxMinor === undefined ? existing.budgetMaxMinor : input.budgetMaxMinor;
          budgetRange(min, max);
          if (input.budgetMinMinor !== undefined || input.budgetMaxMinor !== undefined) {
            changes.currency = await amountCurrency(
              db,
              tenant,
              existing.currency,
              min !== null || max !== null,
              input.expectedCurrency,
            );
          }
          const record = await updateRealEstateProspect(db, tenant, input.id, changes);
          if (!record) throw new TRPCError({ code: 'NOT_FOUND', message: 'Prospect not found' });
          await audit(db, {
            tenantId: tenant,
            actorId: ctx.actorId,
            action: 'real_estate.prospect.update',
            entityType: 'real_estate_prospect',
            entityId: record.id,
            payload: { fields: Object.keys(changes) },
          });
          return record;
        });
      }),
  }),
  visits: router({
    list: strictPermissionProcedure('crm.record.view')
      .input(
        List.extend({
          propertyId: z.string().uuid().optional(),
          contactId: z.string().uuid().optional(),
          startsAfter: IsoDate.optional(),
          startsBefore: IsoDate.optional(),
        }),
      )
      .output(z.array(VisitOutput))
      .query(async ({ input }) => {
        const tenant = await tenantId(input.tenantSlug);
        const filters = listFilters(input);
        if (input.propertyId !== undefined) filters.propertyId = input.propertyId;
        if (input.contactId !== undefined) filters.contactId = input.contactId;
        if (input.startsAfter !== undefined) filters.startsAfter = new Date(input.startsAfter);
        if (input.startsBefore !== undefined) filters.startsBefore = new Date(input.startsBefore);
        return withTenant(tenant, (db) => listRealEstateVisits(db, tenant, filters));
      }),
    get: strictPermissionProcedure('crm.record.view')
      .input(Id)
      .output(VisitOutput)
      .query(async ({ input }) => {
        const tenant = await tenantId(input.tenantSlug);
        const record = await withTenant(tenant, (db) => getRealEstateVisit(db, tenant, input.id));
        if (!record) throw new TRPCError({ code: 'NOT_FOUND', message: 'Visit not found' });
        return record;
      }),
    create: strictPermissionProcedure('crm.record.manage')
      .input(Tenant.merge(VisitFields))
      .output(VisitOutput)
      .mutation(async ({ input, ctx }) => {
        const tenant = await tenantId(input.tenantSlug);
        return withTenant(tenant, async (db) => {
          await propertyExists(db, tenant, input.propertyId);
          await contactExists(db, tenant, input.contactId);
          const record = await createRealEstateVisit(db, {
            tenantId: tenant,
            propertyId: input.propertyId,
            contactId: input.contactId,
            startsAt: new Date(input.startsAt),
            notes: input.notes ?? null,
          });
          await audit(db, {
            tenantId: tenant,
            actorId: ctx.actorId,
            action: 'real_estate.visit.create',
            entityType: 'real_estate_visit',
            entityId: record.id,
            payload: { fields: Object.keys(input).filter((field) => field !== 'tenantSlug') },
          });
          return record;
        });
      }),
    update: strictPermissionProcedure('crm.record.manage')
      .input(Id.merge(UpdateVisitFields))
      .output(VisitOutput)
      .mutation(async ({ input, ctx }) => {
        const tenant = await tenantId(input.tenantSlug);
        return withTenant(tenant, async (db) => {
          const existing = await getRealEstateVisitForUpdate(db, tenant, input.id);
          if (!existing) throw new TRPCError({ code: 'NOT_FOUND', message: 'Visit not found' });
          await propertyExists(db, tenant, input.propertyId ?? existing.propertyId);
          await contactExists(db, tenant, input.contactId ?? existing.contactId);
          const changes: UpdateRealEstateVisitData = {};
          if (input.propertyId !== undefined) changes.propertyId = input.propertyId;
          if (input.contactId !== undefined) changes.contactId = input.contactId;
          if (input.startsAt !== undefined) changes.startsAt = new Date(input.startsAt);
          if (input.notes !== undefined) changes.notes = input.notes;
          const record = await updateRealEstateVisit(db, tenant, input.id, changes);
          if (!record) throw new TRPCError({ code: 'NOT_FOUND', message: 'Visit not found' });
          await audit(db, {
            tenantId: tenant,
            actorId: ctx.actorId,
            action: 'real_estate.visit.update',
            entityType: 'real_estate_visit',
            entityId: record.id,
            payload: { fields: Object.keys(changes) },
          });
          return record;
        });
      }),
  }),
  offers: router({
    list: strictPermissionProcedure('crm.record.view')
      .input(
        List.extend({
          propertyId: z.string().uuid().optional(),
          contactId: z.string().uuid().optional(),
          status: OfferStatus.optional(),
        }),
      )
      .output(z.array(OfferOutput))
      .query(async ({ input }) => {
        const tenant = await tenantId(input.tenantSlug);
        const filters: RealEstateOfferFilters = listFilters(input);
        if (input.propertyId !== undefined) filters.propertyId = input.propertyId;
        if (input.contactId !== undefined) filters.contactId = input.contactId;
        if (input.status !== undefined) filters.status = input.status;
        return withTenant(tenant, (db) => listRealEstateOffers(db, tenant, filters));
      }),
    options: strictPermissionProcedure('crm.record.view')
      .input(Tenant.extend({ propertyId: z.string().uuid() }))
      .output(
        z.array(
          OfferOutput.pick({
            id: true,
            propertyId: true,
            contactId: true,
            amountMinor: true,
            currency: true,
            status: true,
          }),
        ),
      )
      .query(async ({ input }) => {
        const tenant = await tenantId(input.tenantSlug);
        return withTenant(tenant, (db) => listRealEstateOfferOptions(db, tenant, input.propertyId));
      }),
    get: strictPermissionProcedure('crm.record.view')
      .input(Id)
      .output(OfferOutput)
      .query(async ({ input }) => {
        const tenant = await tenantId(input.tenantSlug);
        const record = await withTenant(tenant, (db) => getRealEstateOffer(db, tenant, input.id));
        if (!record) throw new TRPCError({ code: 'NOT_FOUND', message: 'Offer not found' });
        return record;
      }),
    create: strictPermissionProcedure('crm.record.manage')
      .input(Tenant.merge(OfferFields))
      .output(OfferOutput)
      .mutation(async ({ input, ctx }) => {
        const tenant = await tenantId(input.tenantSlug);
        return withTenant(tenant, async (db) => {
          await propertyExists(db, tenant, input.propertyId);
          await contactExists(db, tenant, input.contactId);
          const currency = await configuredCurrency(db, tenant);
          confirmCurrency(currency, input.expectedCurrency);
          const record = await createRealEstateOffer(db, {
            tenantId: tenant,
            propertyId: input.propertyId,
            contactId: input.contactId,
            amountMinor: input.amountMinor,
            currency,
            status: input.status ?? 'registered',
            notes: input.notes ?? null,
          });
          await audit(db, {
            tenantId: tenant,
            actorId: ctx.actorId,
            action: 'real_estate.offer.create',
            entityType: 'real_estate_offer',
            entityId: record.id,
            payload: { fields: Object.keys(input).filter((field) => field !== 'tenantSlug') },
          });
          return record;
        });
      }),
    update: strictPermissionProcedure('crm.record.manage')
      .input(Id.merge(UpdateOfferFields))
      .output(OfferOutput)
      .mutation(async ({ input, ctx }) => {
        const tenant = await tenantId(input.tenantSlug);
        return withTenant(tenant, async (db) => {
          const existing = await getRealEstateOfferForUpdate(db, tenant, input.id);
          if (!existing) throw new TRPCError({ code: 'NOT_FOUND', message: 'Offer not found' });
          await propertyExists(db, tenant, input.propertyId ?? existing.propertyId);
          await contactExists(db, tenant, input.contactId ?? existing.contactId);
          const changes: UpdateRealEstateOfferData = {};
          if (input.propertyId !== undefined) changes.propertyId = input.propertyId;
          if (input.contactId !== undefined) changes.contactId = input.contactId;
          if (input.amountMinor !== undefined) {
            supportedCurrency(existing.currency);
            confirmCurrency(existing.currency, input.expectedCurrency);
            changes.amountMinor = input.amountMinor;
          }
          if (input.status !== undefined) changes.status = input.status;
          if (input.notes !== undefined) changes.notes = input.notes;
          const record = await updateRealEstateOffer(db, tenant, input.id, changes);
          if (!record) throw new TRPCError({ code: 'NOT_FOUND', message: 'Offer not found' });
          await audit(db, {
            tenantId: tenant,
            actorId: ctx.actorId,
            action: 'real_estate.offer.update',
            entityType: 'real_estate_offer',
            entityId: record.id,
            payload: { fields: Object.keys(changes) },
          });
          return record;
        });
      }),
  }),
  operations: router({
    list: strictPermissionProcedure('crm.record.view')
      .input(
        List.extend({
          propertyId: z.string().uuid().optional(),
          contactId: z.string().uuid().optional(),
          status: OperationStatus.optional(),
        }),
      )
      .output(z.array(OperationOutput))
      .query(async ({ input }) => {
        const tenant = await tenantId(input.tenantSlug);
        const filters: RealEstateOperationFilters = listFilters(input);
        if (input.propertyId !== undefined) filters.propertyId = input.propertyId;
        if (input.contactId !== undefined) filters.contactId = input.contactId;
        if (input.status !== undefined) filters.status = input.status;
        return withTenant(tenant, (db) => listRealEstateOperations(db, tenant, filters));
      }),
    get: strictPermissionProcedure('crm.record.view')
      .input(Id)
      .output(OperationOutput)
      .query(async ({ input }) => {
        const tenant = await tenantId(input.tenantSlug);
        const record = await withTenant(tenant, (db) =>
          getRealEstateOperation(db, tenant, input.id),
        );
        if (!record) throw new TRPCError({ code: 'NOT_FOUND', message: 'Operation not found' });
        return record;
      }),
    create: strictPermissionProcedure('crm.record.manage')
      .input(Tenant.merge(OperationFields))
      .output(OperationOutput)
      .mutation(async ({ input, ctx }) => {
        const tenant = await tenantId(input.tenantSlug);
        return withTenant(tenant, async (db) => {
          await propertyExists(db, tenant, input.propertyId);
          await contactExists(db, tenant, input.contactId);
          await offerExists(db, tenant, input.offerId, input.propertyId);
          const record = await createRealEstateOperation(db, {
            tenantId: tenant,
            propertyId: input.propertyId,
            contactId: input.contactId ?? null,
            offerId: input.offerId ?? null,
            status: input.status ?? 'open',
            notes: input.notes ?? null,
          });
          await audit(db, {
            tenantId: tenant,
            actorId: ctx.actorId,
            action: 'real_estate.operation.create',
            entityType: 'real_estate_operation',
            entityId: record.id,
            payload: { fields: Object.keys(input).filter((field) => field !== 'tenantSlug') },
          });
          return record;
        });
      }),
    update: strictPermissionProcedure('crm.record.manage')
      .input(Id.merge(UpdateOperationFields))
      .output(OperationOutput)
      .mutation(async ({ input, ctx }) => {
        const tenant = await tenantId(input.tenantSlug);
        return withTenant(tenant, async (db) => {
          const existing = await getRealEstateOperationForUpdate(db, tenant, input.id);
          if (!existing) throw new TRPCError({ code: 'NOT_FOUND', message: 'Operation not found' });
          const propertyId = input.propertyId ?? existing.propertyId;
          const contactId = input.contactId === undefined ? existing.contactId : input.contactId;
          const offerId = input.offerId === undefined ? existing.offerId : input.offerId;
          await propertyExists(db, tenant, propertyId);
          await contactExists(db, tenant, contactId);
          await offerExists(db, tenant, offerId, propertyId);
          const changes: UpdateRealEstateOperationData = {};
          if (input.propertyId !== undefined) changes.propertyId = input.propertyId;
          if (input.contactId !== undefined) changes.contactId = input.contactId;
          if (input.offerId !== undefined) changes.offerId = input.offerId;
          if (input.status !== undefined) changes.status = input.status;
          if (input.notes !== undefined) changes.notes = input.notes;
          const record = await updateRealEstateOperation(db, tenant, input.id, changes);
          if (!record) throw new TRPCError({ code: 'NOT_FOUND', message: 'Operation not found' });
          await audit(db, {
            tenantId: tenant,
            actorId: ctx.actorId,
            action: 'real_estate.operation.update',
            entityType: 'real_estate_operation',
            entityId: record.id,
            payload: { fields: Object.keys(changes) },
          });
          return record;
        });
      }),
  }),
});
