import { TRPCError } from '@trpc/server';
import {
  withTenant, getOrganizationBySlug, audit,
  listCrmAccounts, getCrmAccount, createCrmAccount, updateCrmAccount,
  listCrmContacts, getCrmContact, createCrmContact, updateCrmContact,
  listCrmDeals, getCrmDeal, createCrmDeal, updateCrmDeal,
  CrmReferenceNotFoundError, buildCreateAuditPayload, buildUpdateAuditPayload,
} from '@hub/db';
import type { AuditFieldMap, CrmAuditEntity, CrmAccount, CrmContact, CrmDeal, HubDb } from '@hub/db';
import { router, strictPermissionProcedure, mergeRouters } from '../trpc.js';
import { sectorCrmRouter } from './crm-sector.js';
import {
  ListAccountsInput, GetByIdInput, CreateAccountInput, UpdateAccountInput,
  ListContactsInput, CreateContactInput, UpdateContactInput,
  ListDealsInput, CreateDealInput, UpdateDealInput,
  AccountOutput, ContactOutput, DealOutput,
  AccountPageOutput, ContactPageOutput, DealPageOutput,
} from '../../lib/crm/schemas.js';

const VIEW = 'crm.record.view';
const MANAGE = 'crm.record.manage';

// ── helpers ──────────────────────────────────────────────────────────────────

async function resolveTenantId(slug: string): Promise<string> {
  const org = await getOrganizationBySlug(slug);
  if (!org) throw new TRPCError({ code: 'NOT_FOUND', message: 'Tenant not found' }); // never echo the slug
  return org.id;
}

const notFound = (what: string): TRPCError => new TRPCError({ code: 'NOT_FOUND', message: `${what} not found` });

/**
 * A reference to an account/contact that does not exist in the tenant is a validation error
 * (spec FR-CRM-03 AC2): BAD_REQUEST with a stable `cause.field`. NOT_FOUND is reserved for the
 * target record itself. Never a 500.
 */
async function mapReferenceErrors<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    if (err instanceof CrmReferenceNotFoundError) {
      const field = err.entity === 'account' ? 'accountId' : 'contactId';
      throw new TRPCError({
        code: 'BAD_REQUEST',
        message: `Invalid reference: ${field}`,
        cause: { field },
      });
    }
    throw err;
  }
}

// Row -> audit field maps (snake_case column names; PII redaction happens in the builders).
// Typed per entity: a misspelt or missing key fails typecheck.
const accountFields = (r: CrmAccount): AuditFieldMap<'crm_account'> => ({
  name: r.name, industry: r.industry, website: r.website, phone: r.phone, notes: r.notes,
});
const contactFields = (r: CrmContact): AuditFieldMap<'crm_contact'> => ({
  first_name: r.firstName, last_name: r.lastName, email: r.email, phone: r.phone,
  job_title: r.jobTitle, account_id: r.accountId,
});
const dealFields = (r: CrmDeal): AuditFieldMap<'crm_deal'> => ({
  title: r.title, account_id: r.accountId, contact_id: r.contactId, stage: r.stage,
  amount: r.amount, currency: r.currency, expected_close_date: r.expectedCloseDate,
});

const ENTITY_NAME = { crm_account: 'account', crm_contact: 'contact', crm_deal: 'deal' } as const satisfies Record<CrmAuditEntity, string>;

async function auditCreate<E extends CrmAuditEntity>(
  db: HubDb, tenantId: string, actorId: string,
  entityType: E, id: string, fields: AuditFieldMap<E>,
): Promise<void> {
  await audit(db, {
    tenantId, actorId,
    action: `crm.${ENTITY_NAME[entityType]}.create`, entityType, entityId: id,
    payload: buildCreateAuditPayload(entityType, fields),
  });
}

/** Writes the update audit row only when something actually changed (spec §5: same stage -> no row). */
async function auditUpdate<E extends CrmAuditEntity>(
  db: HubDb, tenantId: string, actorId: string,
  entityType: E, id: string, before: AuditFieldMap<E>, after: AuditFieldMap<E>,
): Promise<void> {
  const payload = buildUpdateAuditPayload(entityType, before, after);
  if (Object.keys(payload).length === 0) return;
  await audit(db, {
    tenantId, actorId,
    action: `crm.${ENTITY_NAME[entityType]}.update`, entityType, entityId: id, payload,
  });
}

// ── router ───────────────────────────────────────────────────────────────────

const legacyCrmRouter = router({

  // accounts
  listAccounts: strictPermissionProcedure(VIEW)
    .input(ListAccountsInput).output(AccountPageOutput)
    .query(async ({ input }) => {
      const tenantId = await resolveTenantId(input.tenantSlug);
      return withTenant(tenantId, (db) => listCrmAccounts(db, tenantId, { page: input.page, pageSize: input.pageSize }));
    }),

  getAccount: strictPermissionProcedure(VIEW)
    .input(GetByIdInput).output(AccountOutput)
    .query(async ({ input }) => {
      const tenantId = await resolveTenantId(input.tenantSlug);
      return withTenant(tenantId, async (db) => {
        const row = await getCrmAccount(db, tenantId, input.id);
        if (!row) throw notFound('Account');
        return row;
      });
    }),

  createAccount: strictPermissionProcedure(MANAGE)
    .input(CreateAccountInput).output(AccountOutput)
    .mutation(async ({ input, ctx }) => {
      const tenantId = await resolveTenantId(input.tenantSlug);
      return withTenant(tenantId, async (db) => {
        const row = await createCrmAccount(db, tenantId, input);
        await auditCreate(db, tenantId, ctx.actorId, 'crm_account', row.id, accountFields(row));
        return row;
      });
    }),

  updateAccount: strictPermissionProcedure(MANAGE)
    .input(UpdateAccountInput).output(AccountOutput)
    .mutation(async ({ input, ctx }) => {
      const tenantId = await resolveTenantId(input.tenantSlug);
      return withTenant(tenantId, async (db) => {
        const id = input.id;
        const res = await updateCrmAccount(db, tenantId, id, input);
        if (!res) throw notFound('Account');
        await auditUpdate(db, tenantId, ctx.actorId, 'crm_account', id, accountFields(res.before), accountFields(res.after));
        return res.after;
      });
    }),

  // contacts
  listContacts: strictPermissionProcedure(VIEW)
    .input(ListContactsInput).output(ContactPageOutput)
    .query(async ({ input }) => {
      const tenantId = await resolveTenantId(input.tenantSlug);
      return withTenant(tenantId, (db) => listCrmContacts(
        db, tenantId,
        { accountId: input.accountId, search: input.search },
        { page: input.page, pageSize: input.pageSize },
      ));
    }),

  getContact: strictPermissionProcedure(VIEW)
    .input(GetByIdInput).output(ContactOutput)
    .query(async ({ input }) => {
      const tenantId = await resolveTenantId(input.tenantSlug);
      return withTenant(tenantId, async (db) => {
        const row = await getCrmContact(db, tenantId, input.id);
        if (!row) throw notFound('Contact');
        return row;
      });
    }),

  createContact: strictPermissionProcedure(MANAGE)
    .input(CreateContactInput).output(ContactOutput)
    .mutation(async ({ input, ctx }) => {
      const tenantId = await resolveTenantId(input.tenantSlug);
      return mapReferenceErrors(() => withTenant(tenantId, async (db) => {
        const row = await createCrmContact(db, tenantId, input);
        await auditCreate(db, tenantId, ctx.actorId, 'crm_contact', row.id, contactFields(row));
        return row;
      }));
    }),

  updateContact: strictPermissionProcedure(MANAGE)
    .input(UpdateContactInput).output(ContactOutput)
    .mutation(async ({ input, ctx }) => {
      const tenantId = await resolveTenantId(input.tenantSlug);
      return mapReferenceErrors(() => withTenant(tenantId, async (db) => {
        const id = input.id;
        const res = await updateCrmContact(db, tenantId, id, input);
        if (!res) throw notFound('Contact');
        await auditUpdate(db, tenantId, ctx.actorId, 'crm_contact', id, contactFields(res.before), contactFields(res.after));
        return res.after;
      }));
    }),

  // deals
  listDeals: strictPermissionProcedure(VIEW)
    .input(ListDealsInput).output(DealPageOutput)
    .query(async ({ input }) => {
      const tenantId = await resolveTenantId(input.tenantSlug);
      const page = await withTenant(tenantId, (db) => listCrmDeals(
        db, tenantId,
        { stage: input.stage, accountId: input.accountId },
        { page: input.page, pageSize: input.pageSize },
      ));
      return { ...page, items: page.items.map((d) => DealOutput.parse(d)) };
    }),

  getDeal: strictPermissionProcedure(VIEW)
    .input(GetByIdInput).output(DealOutput)
    .query(async ({ input }) => {
      const tenantId = await resolveTenantId(input.tenantSlug);
      return withTenant(tenantId, async (db) => {
        const row = await getCrmDeal(db, tenantId, input.id);
        if (!row) throw notFound('Deal');
        return DealOutput.parse(row);
      });
    }),

  createDeal: strictPermissionProcedure(MANAGE)
    .input(CreateDealInput).output(DealOutput)
    .mutation(async ({ input, ctx }) => {
      const tenantId = await resolveTenantId(input.tenantSlug);
      return mapReferenceErrors(() => withTenant(tenantId, async (db) => {
        const row = await createCrmDeal(db, tenantId, input);
        await auditCreate(db, tenantId, ctx.actorId, 'crm_deal', row.id, dealFields(row));
        return DealOutput.parse(row);
      }));
    }),

  updateDeal: strictPermissionProcedure(MANAGE)
    .input(UpdateDealInput).output(DealOutput)
    .mutation(async ({ input, ctx }) => {
      const tenantId = await resolveTenantId(input.tenantSlug);
      return mapReferenceErrors(() => withTenant(tenantId, async (db) => {
        const id = input.id;
        const res = await updateCrmDeal(db, tenantId, id, input);
        if (!res) throw notFound('Deal');
        await auditUpdate(db, tenantId, ctx.actorId, 'crm_deal', id, dealFields(res.before), dealFields(res.after));
        return DealOutput.parse(res.after);
      }));
    }),
});

export const crmRouter = mergeRouters(legacyCrmRouter, sectorCrmRouter);
export type CrmRouter = typeof crmRouter;
