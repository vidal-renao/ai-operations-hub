import { TRPCError } from '@trpc/server';
import { z } from 'zod';
import {
  audit, createMspContract, createMspQuote, getCrmAccount, getMspContract,
  getMspQuote, getMspQuoteForUpdate, getMspSettings, getMspSettingsForUpdate, getOrganizationBySlug,
  listMspContracts, listMspQuoteLines, listMspQuotes, replaceMspQuoteLines,
  listMspContractOptions,
  setMspCurrency, updateMspContract, updateMspQuote, withTenant,
} from '@hub/db';
import type { HubDb } from '@hub/db';
import { currencyMinorDigits, validateQuotePricing } from '@/lib/msp-money';
import { strictPermissionProcedure, router } from '../trpc';

const Tenant = z.object({ tenantSlug: z.string().min(1) });
const Id = Tenant.extend({ id: z.string().uuid() });
const List = Tenant.extend({ limit: z.number().int().min(1).max(100).default(50), offset: z.number().int().min(0).default(0) });
const IsoDate = z.string().datetime({ offset: true }).nullable();
const ResponseMinutes = z.number().int().positive().max(10_000_000).nullable();
const ContractFields = z.object({
  accountId: z.string().uuid(),
  title: z.string().trim().min(1).max(255),
  notes: z.string().max(10_000).nullable().optional(),
  startsAt: IsoDate.optional(),
  renewsAt: IsoDate.optional(),
  slaMode: z.enum(['business_hours', 'continuous', 'record_only']),
  responseLowMinutes: ResponseMinutes.optional(),
  responseMediumMinutes: ResponseMinutes.optional(),
  responseHighMinutes: ResponseMinutes.optional(),
  responseCriticalMinutes: ResponseMinutes.optional(),
});
const ContractOutput = z.object({
  id: z.string().uuid(), tenantId: z.string().uuid(), accountId: z.string().uuid(), title: z.string(), notes: z.string().nullable(),
  startsAt: z.date().nullable().transform((d) => d?.toISOString() ?? null),
  renewsAt: z.date().nullable().transform((d) => d?.toISOString() ?? null),
  slaMode: z.enum(['business_hours', 'continuous', 'record_only']),
  responseLowMinutes: z.number().nullable(), responseMediumMinutes: z.number().nullable(),
  responseHighMinutes: z.number().nullable(), responseCriticalMinutes: z.number().nullable(),
  createdAt: z.date().transform((d) => d.toISOString()), updatedAt: z.date().transform((d) => d.toISOString()),
});
const Minor = z.string().regex(/^(0|[1-9][0-9]{0,19})$/);
const Line = z.object({
  description: z.string().trim().min(1).max(1000),
  quantity: z.string().min(1).max(20),
  unitPriceMinor: Minor,
});
const Pricing = z.object({
  pricingMode: z.enum(['lines', 'manual']),
  manualTotalMinor: Minor.optional(),
  lines: z.array(Line).max(100).default([]),
});
const QuoteFields = z.object({
  accountId: z.string().uuid(), title: z.string().trim().min(1).max(255), notes: z.string().max(10_000).nullable().optional(),
  expectedCurrency: z.string().regex(/^[A-Z]{3}$/),
});
const QuoteOutput = z.object({
  id: z.string().uuid(), tenantId: z.string().uuid(), accountId: z.string().uuid(), title: z.string(), notes: z.string().nullable(),
  currency: z.string(), status: z.enum(['draft', 'sent', 'accepted', 'rejected']),
  pricingMode: z.enum(['lines', 'manual']), totalMinor: Minor,
  createdAt: z.date().transform((d) => d.toISOString()), updatedAt: z.date().transform((d) => d.toISOString()),
});
const LineOutput = z.object({
  id: z.string().uuid(), position: z.number(), description: z.string(), quantity: z.string(),
  unitPriceMinor: Minor, lineTotalMinor: Minor,
});

async function tenantId(slug: string): Promise<string> {
  const organization = await getOrganizationBySlug(slug);
  if (!organization || !organization.activeModules.includes('crm') || !organization.activeModules.includes('itsm') || !organization.activeModules.includes('msp_crm')) {
    throw new TRPCError({ code: 'NOT_FOUND', message: 'IT/MSP CRM not available' });
  }
  return organization.id;
}

async function accountExists(db: HubDb, tenant: string, accountId: string): Promise<void> {
  if (!await getCrmAccount(db, tenant, accountId)) {
    throw new TRPCError({ code: 'BAD_REQUEST', message: 'Invalid customer account' });
  }
}

function priced(mode: 'lines' | 'manual', lines: z.infer<typeof Line>[], manual: string | undefined) {
  try { return validateQuotePricing(mode, lines, manual); }
  catch (error) {
    if (error instanceof RangeError) throw new TRPCError({ code: 'BAD_REQUEST', message: error.message });
    throw error;
  }
}

const transitions: Record<string, readonly string[]> = {
  draft: ['sent'], sent: ['accepted', 'rejected'], accepted: [], rejected: [],
};

export const mspCrmRouter = router({
  settings: router({
    get: strictPermissionProcedure('crm.record.view').input(Tenant)
      .output(z.object({ currency: z.string() }).nullable())
      .query(async ({ input }) => {
        const tenant = await tenantId(input.tenantSlug);
        const settings = await withTenant(tenant, (db) => getMspSettings(db, tenant));
        return settings ? { currency: settings.currency } : null;
      }),
    setCurrency: strictPermissionProcedure('crm.record.manage')
      .input(Tenant.extend({ currency: z.string().regex(/^[A-Z]{3}$/) }))
      .output(z.object({ currency: z.string() }))
      .mutation(async ({ input, ctx }) => {
        try { currencyMinorDigits(input.currency); }
        catch { throw new TRPCError({ code: 'BAD_REQUEST', message: 'Currency minor units are unsupported' }); }
        const tenant = await tenantId(input.tenantSlug);
        return withTenant(tenant, async (db) => {
          const settings = await setMspCurrency(db, tenant, input.currency);
          await audit(db, { tenantId: tenant, actorId: ctx.actorId, action: 'msp.currency.set',
            entityType: 'msp_settings', entityId: tenant, payload: { currency: input.currency } });
          return { currency: settings.currency };
        });
      }),
  }),
  contracts: router({
    options: strictPermissionProcedure('crm.record.view').input(Tenant)
      .output(z.array(z.object({ id: z.string().uuid(), title: z.string(), accountId: z.string().uuid() })))
      .query(async ({ input }) => {
        const tenant = await tenantId(input.tenantSlug);
        return withTenant(tenant, (db) => listMspContractOptions(db, tenant));
      }),
    list: strictPermissionProcedure('crm.record.view').input(List).output(z.array(ContractOutput))
      .query(async ({ input }) => {
        const tenant = await tenantId(input.tenantSlug);
        return withTenant(tenant, (db) => listMspContracts(db, tenant, { limit: input.limit, offset: input.offset }));
      }),
    get: strictPermissionProcedure('crm.record.view').input(Id).output(ContractOutput)
      .query(async ({ input }) => {
        const tenant = await tenantId(input.tenantSlug);
        return withTenant(tenant, async (db) => {
          const record = await getMspContract(db, tenant, input.id);
          if (!record) throw new TRPCError({ code: 'NOT_FOUND' });
          return record;
        });
      }),
    create: strictPermissionProcedure('crm.record.manage').input(Tenant.merge(ContractFields)).output(ContractOutput)
      .mutation(async ({ input, ctx }) => {
        const tenant = await tenantId(input.tenantSlug);
        return withTenant(tenant, async (db) => {
          await accountExists(db, tenant, input.accountId);
          const record = await createMspContract(db, tenant, {
            accountId: input.accountId, title: input.title, notes: input.notes ?? null, slaMode: input.slaMode,
            responseLowMinutes: input.responseLowMinutes ?? null,
            responseMediumMinutes: input.responseMediumMinutes ?? null,
            responseHighMinutes: input.responseHighMinutes ?? null,
            responseCriticalMinutes: input.responseCriticalMinutes ?? null,
            startsAt: input.startsAt ? new Date(input.startsAt) : null,
            renewsAt: input.renewsAt ? new Date(input.renewsAt) : null,
          });
          await audit(db, { tenantId: tenant, actorId: ctx.actorId, action: 'msp.contract.create',
            entityType: 'msp_contract', entityId: record.id, payload: { accountId: record.accountId, slaMode: record.slaMode } });
          return record;
        });
      }),
    update: strictPermissionProcedure('crm.record.manage').input(Id.merge(ContractFields.partial())).output(ContractOutput)
      .mutation(async ({ input, ctx }) => {
        const tenant = await tenantId(input.tenantSlug);
        return withTenant(tenant, async (db) => {
          if (input.accountId !== undefined) await accountExists(db, tenant, input.accountId);
          const patch: Parameters<typeof updateMspContract>[3] = {};
          if (input.accountId !== undefined) patch.accountId = input.accountId;
          if (input.title !== undefined) patch.title = input.title;
          if (input.notes !== undefined) patch.notes = input.notes;
          if (input.slaMode !== undefined) patch.slaMode = input.slaMode;
          if (input.responseLowMinutes !== undefined) patch.responseLowMinutes = input.responseLowMinutes;
          if (input.responseMediumMinutes !== undefined) patch.responseMediumMinutes = input.responseMediumMinutes;
          if (input.responseHighMinutes !== undefined) patch.responseHighMinutes = input.responseHighMinutes;
          if (input.responseCriticalMinutes !== undefined) patch.responseCriticalMinutes = input.responseCriticalMinutes;
          if (input.startsAt !== undefined) patch.startsAt = input.startsAt ? new Date(input.startsAt) : null;
          if (input.renewsAt !== undefined) patch.renewsAt = input.renewsAt ? new Date(input.renewsAt) : null;
          const record = await updateMspContract(db, tenant, input.id, patch);
          if (!record) throw new TRPCError({ code: 'NOT_FOUND' });
          await audit(db, { tenantId: tenant, actorId: ctx.actorId, action: 'msp.contract.update',
            entityType: 'msp_contract', entityId: record.id, payload: { fields: Object.keys(patch) } });
          return record;
        });
      }),
  }),
  quotes: router({
    list: strictPermissionProcedure('crm.record.view').input(List).output(z.array(QuoteOutput))
      .query(async ({ input }) => {
        const tenant = await tenantId(input.tenantSlug);
        return withTenant(tenant, (db) => listMspQuotes(db, tenant, { limit: input.limit, offset: input.offset }));
      }),
    get: strictPermissionProcedure('crm.record.view').input(Id).output(QuoteOutput.extend({ lines: z.array(LineOutput) }))
      .query(async ({ input }) => {
        const tenant = await tenantId(input.tenantSlug);
        return withTenant(tenant, async (db) => {
          const record = await getMspQuote(db, tenant, input.id);
          if (!record) throw new TRPCError({ code: 'NOT_FOUND' });
          const lines = await listMspQuoteLines(db, tenant, record.id);
          return { ...record, lines };
        });
      }),
    create: strictPermissionProcedure('crm.record.manage').input(Tenant.merge(QuoteFields).merge(Pricing)).output(QuoteOutput)
      .mutation(async ({ input, ctx }) => {
        const tenant = await tenantId(input.tenantSlug);
        const price = priced(input.pricingMode, input.lines, input.manualTotalMinor);
        return withTenant(tenant, async (db) => {
          await accountExists(db, tenant, input.accountId);
          const settings = await getMspSettingsForUpdate(db, tenant);
          if (!settings) throw new TRPCError({ code: 'PRECONDITION_FAILED', message: 'Configure company currency first' });
          if (settings.currency !== input.expectedCurrency) {
            throw new TRPCError({ code: 'BAD_REQUEST', message: 'Company currency changed; review the amount' });
          }
          const record = await createMspQuote(db, tenant, {
            accountId: input.accountId, title: input.title, notes: input.notes ?? null,
            currency: settings.currency, pricingMode: input.pricingMode, totalMinor: price.totalMinor,
          });
          await replaceMspQuoteLines(db, tenant, record.id, price.lines);
          await audit(db, { tenantId: tenant, actorId: ctx.actorId, action: 'msp.quote.create',
            entityType: 'msp_quote', entityId: record.id,
            payload: { accountId: record.accountId, currency: record.currency, pricingMode: record.pricingMode } });
          return record;
        });
      }),
    update: strictPermissionProcedure('crm.record.manage').input(Id.extend({ title: z.string().trim().min(1).max(255).optional(), notes: z.string().max(10_000).nullable().optional() }))
      .output(QuoteOutput).mutation(async ({ input, ctx }) => {
        const tenant = await tenantId(input.tenantSlug);
        return withTenant(tenant, async (db) => {
          const patch: Parameters<typeof updateMspQuote>[3] = {};
          if (input.title !== undefined) patch.title = input.title;
          if (input.notes !== undefined) patch.notes = input.notes;
          const record = await updateMspQuote(db, tenant, input.id, patch);
          if (!record) throw new TRPCError({ code: 'NOT_FOUND' });
          await audit(db, { tenantId: tenant, actorId: ctx.actorId, action: 'msp.quote.update',
            entityType: 'msp_quote', entityId: record.id, payload: { fields: ['title', 'notes'].filter((f) => input[f as 'title' | 'notes'] !== undefined) } });
          return record;
        });
      }),
    setPricing: strictPermissionProcedure('crm.record.manage').input(Id.merge(Pricing)).output(QuoteOutput)
      .mutation(async ({ input, ctx }) => {
        const tenant = await tenantId(input.tenantSlug);
        const price = priced(input.pricingMode, input.lines, input.manualTotalMinor);
        return withTenant(tenant, async (db) => {
          const existing = await getMspQuoteForUpdate(db, tenant, input.id);
          if (!existing) throw new TRPCError({ code: 'NOT_FOUND' });
          const record = await updateMspQuote(db, tenant, input.id, { pricingMode: input.pricingMode, totalMinor: price.totalMinor });
          if (!record) throw new TRPCError({ code: 'NOT_FOUND' });
          await replaceMspQuoteLines(db, tenant, input.id, price.lines);
          await audit(db, { tenantId: tenant, actorId: ctx.actorId, action: 'msp.quote.price',
            entityType: 'msp_quote', entityId: record.id, payload: { pricingMode: record.pricingMode, lineCount: price.lines.length } });
          return record;
        });
      }),
    setStatus: strictPermissionProcedure('crm.record.manage')
      .input(Id.extend({ status: z.enum(['sent', 'accepted', 'rejected']) })).output(QuoteOutput)
      .mutation(async ({ input, ctx }) => {
        const tenant = await tenantId(input.tenantSlug);
        return withTenant(tenant, async (db) => {
          const existing = await getMspQuoteForUpdate(db, tenant, input.id);
          if (!existing) throw new TRPCError({ code: 'NOT_FOUND' });
          if (!transitions[existing.status]?.includes(input.status)) {
            throw new TRPCError({ code: 'BAD_REQUEST', message: 'Invalid quote status transition' });
          }
          const record = await updateMspQuote(db, tenant, input.id, { status: input.status });
          if (!record) throw new TRPCError({ code: 'NOT_FOUND' });
          await audit(db, { tenantId: tenant, actorId: ctx.actorId, action: 'msp.quote.status',
            entityType: 'msp_quote', entityId: record.id, payload: { from: existing.status, to: record.status } });
          return record;
        });
      }),
  }),
});
