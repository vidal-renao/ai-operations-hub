import { z } from 'zod';
import { TRPCError } from '@trpc/server';
import {
  withTenant, getOrganizationBySlug, audit,
  listCrmAccounts, getCrmAccount, createCrmAccount, updateCrmAccount, listCrmAccountOptions,
  listCrmContacts, getCrmContact, createCrmContact, updateCrmContact, listCrmContactOptions,
  listCrmDeals, getCrmDeal, createCrmDeal, updateCrmDeal, listCrmDealOptions,
  listCrmTasks, getCrmTask, createCrmTask, updateCrmTask,
} from '@hub/db';
import type { HubDb, UpdateCrmAccountData, UpdateCrmContactData, UpdateCrmDealData, UpdateCrmTaskData, CrmTaskListFilters } from '@hub/db';
import { permissionProcedure, router } from '../trpc';

const TenantInput = z.object({ tenantSlug: z.string().min(1) });
const RecordFields = z.object({
  name: z.string().trim().min(1).max(255),
  email: z.string().trim().email().max(320).nullable().optional(),
  phone: z.string().trim().max(64).nullable().optional(),
  notes: z.string().max(10_000).nullable().optional(),
});
const ListInput = TenantInput.extend({
  query: z.string().trim().max(320).optional(),
  limit: z.number().int().min(1).max(100).default(50),
  offset: z.number().int().min(0).default(0),
});
const IdInput = TenantInput.extend({ id: z.string().uuid() });
const CreateAccountInput = TenantInput.merge(RecordFields);
const UpdateFields = RecordFields.partial();
const UpdateAccountInput = IdInput.merge(UpdateFields);
const CreateContactInput = CreateAccountInput.extend({ accountId: z.string().uuid().nullable().optional() });
const UpdateContactInput = UpdateAccountInput.extend({ accountId: z.string().uuid().nullable().optional() });
const OutputFields = {
  id: z.string().uuid(), name: z.string(), email: z.string().nullable(),
  phone: z.string().nullable(), notes: z.string().nullable(),
  createdAt: z.date().transform((date) => date.toISOString()),
  updatedAt: z.date().transform((date) => date.toISOString()),
};
const AccountOutput = z.object(OutputFields);
const ContactOutput = AccountOutput.extend({ accountId: z.string().uuid().nullable() });

const DealFields = z.object({
  title: z.string().trim().min(1).max(255),
  notes: z.string().max(10_000).nullable().optional(),
  accountId: z.string().uuid().nullable().optional(),
  contactId: z.string().uuid().nullable().optional(),
});
const TaskFields = z.object({
  title: z.string().trim().min(1).max(255),
  notes: z.string().max(10_000).nullable().optional(),
  dueAt: z.string().datetime({ offset: true }).nullable().optional(),
  completed: z.boolean().optional(),
  dealId: z.string().uuid().nullable().optional(),
});
const UpdateDealFields = DealFields.partial();
const UpdateTaskFields = TaskFields.partial();
const DealOutput = z.object({
  id: OutputFields.id, title: z.string(), notes: z.string().nullable(),
  accountId: z.string().uuid().nullable(), contactId: z.string().uuid().nullable(),
  createdAt: OutputFields.createdAt, updatedAt: OutputFields.updatedAt,
});
const TaskOutput = z.object({
  id: OutputFields.id, title: z.string(), notes: z.string().nullable(),
  dueAt: z.date().nullable().transform((date) => date?.toISOString() ?? null),
  completed: z.boolean(), dealId: z.string().uuid().nullable(),
  createdAt: OutputFields.createdAt, updatedAt: OutputFields.updatedAt,
});

function dealChanges(input: z.infer<typeof UpdateDealFields>): UpdateCrmDealData {
  const changes: UpdateCrmDealData = {};
  if (input.title !== undefined) changes.title = input.title;
  if (input.notes !== undefined) changes.notes = input.notes;
  if (input.accountId !== undefined) changes.accountId = input.accountId;
  if (input.contactId !== undefined) changes.contactId = input.contactId;
  return changes;
}

function taskChanges(input: z.infer<typeof UpdateTaskFields>): UpdateCrmTaskData {
  const changes: UpdateCrmTaskData = {};
  if (input.title !== undefined) changes.title = input.title;
  if (input.notes !== undefined) changes.notes = input.notes;
  if (input.dueAt !== undefined) changes.dueAt = input.dueAt === null ? null : new Date(input.dueAt);
  if (input.completed !== undefined) changes.completed = input.completed;
  if (input.dealId !== undefined) changes.dealId = input.dealId;
  return changes;
}

async function validateContact(db: HubDb, tenantId: string, contactId: string | null | undefined): Promise<void> {
  if (contactId && !await getCrmContact(db, tenantId, contactId)) {
    throw new TRPCError({ code: 'BAD_REQUEST', message: 'Invalid associated contact' });
  }
}

async function validateDeal(db: HubDb, tenantId: string, dealId: string | null | undefined): Promise<void> {
  if (dealId && !await getCrmDeal(db, tenantId, dealId)) {
    throw new TRPCError({ code: 'BAD_REQUEST', message: 'Invalid associated opportunity' });
  }
}

async function resolveTenantId(tenantSlug: string): Promise<string> {
  const organization = await getOrganizationBySlug(tenantSlug);
  if (!organization?.activeModules.includes('crm')) {
    throw new TRPCError({ code: 'NOT_FOUND', message: 'CRM not available' });
  }
  return organization.id;
}

function recordChanges(input: z.infer<typeof UpdateFields>): UpdateCrmAccountData {
  const changes: UpdateCrmAccountData = {};
  if (input.name !== undefined) changes.name = input.name;
  if (input.email !== undefined) changes.email = input.email;
  if (input.phone !== undefined) changes.phone = input.phone;
  if (input.notes !== undefined) changes.notes = input.notes;
  return changes;
}

async function validateAccount(db: HubDb, tenantId: string, accountId: string | null | undefined): Promise<void> {
  if (accountId && !await getCrmAccount(db, tenantId, accountId)) {
    throw new TRPCError({ code: 'BAD_REQUEST', message: 'Invalid associated company' });
  }
}

export const crmRouter = router({
  accounts: router({
    list: permissionProcedure('crm.record.view').input(ListInput).output(z.array(AccountOutput))
      .query(async ({ input }) => {
        const tenantId = await resolveTenantId(input.tenantSlug);
        const filters = { limit: input.limit, offset: input.offset, ...(input.query !== undefined ? { query: input.query } : {}) };
        return withTenant(tenantId, (db) => listCrmAccounts(db, tenantId, filters));
      }),
    options: permissionProcedure('crm.record.view').input(TenantInput)
      .output(z.array(z.object({ id: z.string().uuid(), name: z.string() })))
      .query(async ({ input }) => {
        const tenantId = await resolveTenantId(input.tenantSlug);
        return withTenant(tenantId, (db) => listCrmAccountOptions(db, tenantId));
      }),
    get: permissionProcedure('crm.record.view').input(IdInput).output(AccountOutput)
      .query(async ({ input }) => {
        const tenantId = await resolveTenantId(input.tenantSlug);
        return withTenant(tenantId, async (db) => {
          const record = await getCrmAccount(db, tenantId, input.id);
          if (!record) throw new TRPCError({ code: 'NOT_FOUND', message: 'Company not found' });
          return record;
        });
      }),
    create: permissionProcedure('crm.record.manage').input(CreateAccountInput).output(AccountOutput)
      .mutation(async ({ input, ctx }) => {
        const tenantId = await resolveTenantId(input.tenantSlug);
        return withTenant(tenantId, async (db) => {
          const record = await createCrmAccount(db, {
            tenantId, name: input.name, email: input.email ?? null, phone: input.phone ?? null, notes: input.notes ?? null,
          });
          await audit(db, {
            tenantId, actorId: ctx.actorId, action: 'crm.account.create', entityType: 'crm_account', entityId: record.id,
            payload: { fields: ['name', 'email', 'phone', 'notes'] },
          });
          return record;
        });
      }),
    update: permissionProcedure('crm.record.manage').input(UpdateAccountInput).output(AccountOutput)
      .mutation(async ({ input, ctx }) => {
        const tenantId = await resolveTenantId(input.tenantSlug);
        return withTenant(tenantId, async (db) => {
          const changes = recordChanges(input);
          const record = await updateCrmAccount(db, tenantId, input.id, changes);
          if (!record) throw new TRPCError({ code: 'NOT_FOUND', message: 'Company not found' });
          await audit(db, {
            tenantId, actorId: ctx.actorId, action: 'crm.account.update', entityType: 'crm_account', entityId: record.id,
            payload: { fields: Object.keys(changes) },
          });
          return record;
        });
      }),
  }),
  contacts: router({
    options: permissionProcedure('crm.record.view').input(TenantInput)
      .output(z.array(z.object({ id: z.string().uuid(), name: z.string() })))
      .query(async ({ input }) => {
        const tenantId = await resolveTenantId(input.tenantSlug);
        return withTenant(tenantId, (db) => listCrmContactOptions(db, tenantId));
      }),
    list: permissionProcedure('crm.record.view').input(ListInput).output(z.array(ContactOutput))
      .query(async ({ input }) => {
        const tenantId = await resolveTenantId(input.tenantSlug);
        const filters = { limit: input.limit, offset: input.offset, ...(input.query !== undefined ? { query: input.query } : {}) };
        return withTenant(tenantId, (db) => listCrmContacts(db, tenantId, filters));
      }),
    get: permissionProcedure('crm.record.view').input(IdInput).output(ContactOutput)
      .query(async ({ input }) => {
        const tenantId = await resolveTenantId(input.tenantSlug);
        return withTenant(tenantId, async (db) => {
          const record = await getCrmContact(db, tenantId, input.id);
          if (!record) throw new TRPCError({ code: 'NOT_FOUND', message: 'Contact not found' });
          return record;
        });
      }),
    create: permissionProcedure('crm.record.manage').input(CreateContactInput).output(ContactOutput)
      .mutation(async ({ input, ctx }) => {
        const tenantId = await resolveTenantId(input.tenantSlug);
        return withTenant(tenantId, async (db) => {
          await validateAccount(db, tenantId, input.accountId);
          const record = await createCrmContact(db, {
            tenantId, name: input.name, email: input.email ?? null, phone: input.phone ?? null,
            notes: input.notes ?? null, accountId: input.accountId ?? null,
          });
          await audit(db, {
            tenantId, actorId: ctx.actorId, action: 'crm.contact.create', entityType: 'crm_contact', entityId: record.id,
            payload: { fields: ['name', 'email', 'phone', 'notes', 'accountId'] },
          });
          return record;
        });
      }),
    update: permissionProcedure('crm.record.manage').input(UpdateContactInput).output(ContactOutput)
      .mutation(async ({ input, ctx }) => {
        const tenantId = await resolveTenantId(input.tenantSlug);
        return withTenant(tenantId, async (db) => {
          const changes: UpdateCrmContactData = recordChanges(input);
          if (input.accountId !== undefined) {
            await validateAccount(db, tenantId, input.accountId);
            changes.accountId = input.accountId;
          }
          const record = await updateCrmContact(db, tenantId, input.id, changes);
          if (!record) throw new TRPCError({ code: 'NOT_FOUND', message: 'Contact not found' });
          await audit(db, {
            tenantId, actorId: ctx.actorId, action: 'crm.contact.update', entityType: 'crm_contact', entityId: record.id,
            payload: { fields: Object.keys(changes) },
          });
          return record;
        });
      }),
  }),
  deals: router({
    list: permissionProcedure('crm.record.view').input(ListInput).output(z.array(DealOutput))
      .query(async ({ input }) => {
        const tenantId = await resolveTenantId(input.tenantSlug);
        const filters = { limit: input.limit, offset: input.offset, ...(input.query !== undefined ? { query: input.query } : {}) };
        return withTenant(tenantId, (db) => listCrmDeals(db, tenantId, filters));
      }),
    options: permissionProcedure('crm.record.view').input(TenantInput)
      .output(z.array(z.object({ id: z.string().uuid(), title: z.string() })))
      .query(async ({ input }) => {
        const tenantId = await resolveTenantId(input.tenantSlug);
        return withTenant(tenantId, (db) => listCrmDealOptions(db, tenantId));
      }),
    get: permissionProcedure('crm.record.view').input(IdInput).output(DealOutput)
      .query(async ({ input }) => {
        const tenantId = await resolveTenantId(input.tenantSlug);
        return withTenant(tenantId, async (db) => {
          const record = await getCrmDeal(db, tenantId, input.id);
          if (!record) throw new TRPCError({ code: 'NOT_FOUND', message: 'Opportunity not found' });
          return record;
        });
      }),
    create: permissionProcedure('crm.record.manage').input(TenantInput.merge(DealFields)).output(DealOutput)
      .mutation(async ({ input, ctx }) => {
        const tenantId = await resolveTenantId(input.tenantSlug);
        return withTenant(tenantId, async (db) => {
          await validateAccount(db, tenantId, input.accountId);
          await validateContact(db, tenantId, input.contactId);
          const record = await createCrmDeal(db, {
            tenantId, title: input.title, notes: input.notes ?? null,
            accountId: input.accountId ?? null, contactId: input.contactId ?? null,
          });
          await audit(db, {
            tenantId, actorId: ctx.actorId, action: 'crm.deal.create', entityType: 'crm_deal', entityId: record.id,
            payload: { fields: ['title', 'notes', 'accountId', 'contactId'] },
          });
          return record;
        });
      }),
    update: permissionProcedure('crm.record.manage').input(IdInput.merge(UpdateDealFields)).output(DealOutput)
      .mutation(async ({ input, ctx }) => {
        const tenantId = await resolveTenantId(input.tenantSlug);
        return withTenant(tenantId, async (db) => {
          const changes = dealChanges(input);
          await validateAccount(db, tenantId, changes.accountId);
          await validateContact(db, tenantId, changes.contactId);
          const record = await updateCrmDeal(db, tenantId, input.id, changes);
          if (!record) throw new TRPCError({ code: 'NOT_FOUND', message: 'Opportunity not found' });
          await audit(db, {
            tenantId, actorId: ctx.actorId, action: 'crm.deal.update', entityType: 'crm_deal', entityId: record.id,
            payload: { fields: Object.keys(changes) },
          });
          return record;
        });
      }),
  }),
  tasks: router({
    list: permissionProcedure('crm.record.view').input(ListInput.extend({
      completed: z.boolean().optional(), dueBefore: z.string().datetime({ offset: true }).optional(),
    })).output(z.array(TaskOutput))
      .query(async ({ input }) => {
        const tenantId = await resolveTenantId(input.tenantSlug);
        const filters: CrmTaskListFilters = { limit: input.limit, offset: input.offset };
        if (input.query !== undefined) filters.query = input.query;
        if (input.completed !== undefined) filters.completed = input.completed;
        if (input.dueBefore !== undefined) filters.dueBefore = new Date(input.dueBefore);
        return withTenant(tenantId, (db) => listCrmTasks(db, tenantId, filters));
      }),
    get: permissionProcedure('crm.record.view').input(IdInput).output(TaskOutput)
      .query(async ({ input }) => {
        const tenantId = await resolveTenantId(input.tenantSlug);
        return withTenant(tenantId, async (db) => {
          const record = await getCrmTask(db, tenantId, input.id);
          if (!record) throw new TRPCError({ code: 'NOT_FOUND', message: 'Task not found' });
          return record;
        });
      }),
    create: permissionProcedure('crm.record.manage').input(TenantInput.merge(TaskFields)).output(TaskOutput)
      .mutation(async ({ input, ctx }) => {
        const tenantId = await resolveTenantId(input.tenantSlug);
        return withTenant(tenantId, async (db) => {
          await validateDeal(db, tenantId, input.dealId);
          const record = await createCrmTask(db, {
            tenantId, title: input.title, notes: input.notes ?? null,
            dueAt: input.dueAt ? new Date(input.dueAt) : null,
            completed: input.completed ?? false, dealId: input.dealId ?? null,
          });
          await audit(db, {
            tenantId, actorId: ctx.actorId, action: 'crm.task.create', entityType: 'crm_task', entityId: record.id,
            payload: { fields: ['title', 'notes', 'dueAt', 'completed', 'dealId'] },
          });
          return record;
        });
      }),
    update: permissionProcedure('crm.record.manage').input(IdInput.merge(UpdateTaskFields)).output(TaskOutput)
      .mutation(async ({ input, ctx }) => {
        const tenantId = await resolveTenantId(input.tenantSlug);
        return withTenant(tenantId, async (db) => {
          const changes = taskChanges(input);
          await validateDeal(db, tenantId, changes.dealId);
          const record = await updateCrmTask(db, tenantId, input.id, changes);
          if (!record) throw new TRPCError({ code: 'NOT_FOUND', message: 'Task not found' });
          await audit(db, {
            tenantId, actorId: ctx.actorId, action: 'crm.task.update', entityType: 'crm_task', entityId: record.id,
            payload: { fields: Object.keys(changes) },
          });
          return record;
        });
      }),
  }),
});
