import { TRPCError } from '@trpc/server';
import { hasPermission } from '@hub/core';
import { z } from 'zod';
import {
  audit, countAssetContractConflicts, createMspAsset, createMspMaintenance,
  getCrmAccount, getMspAsset, getMspContract, getMspMaintenance,
  getMspTicketForUpdate, getOrganizationBySlug, listMspAssets, listMspAssetOptions, listMspMaintenance,
  setMspTicketContract, updateMspAsset, updateMspMaintenance, withTenant,
} from '@hub/db';
import type { HubDb } from '@hub/db';
import { strictPermissionProcedure, router } from '../trpc';

const Tenant = z.object({ tenantSlug: z.string().min(1) });
const Id = Tenant.extend({ id: z.string().uuid() });
const List = Tenant.extend({
  limit: z.number().int().min(1).max(100).default(50),
  offset: z.number().int().min(0).default(0),
});
const AssetFields = z.object({
  accountId: z.string().uuid(), name: z.string().trim().min(1).max(255),
  type: z.string().trim().min(1).max(64),
  serialNumber: z.string().trim().max(255).nullable().optional(),
});
const AssetOutput = z.object({
  id: z.string().uuid(), tenantId: z.string().uuid(), accountId: z.string().uuid().nullable(),
  name: z.string(), type: z.string(), serialNumber: z.string().nullable(),
  status: z.string(), assignedTo: z.string().nullable(),
  createdAt: z.date().transform((d) => d.toISOString()),
  updatedAt: z.date().transform((d) => d.toISOString()),
});
const MaintenanceFields = z.object({
  assetId: z.string().uuid(), title: z.string().trim().min(1).max(255),
  scheduledAt: z.string().datetime({ offset: true }),
  notes: z.string().max(10_000).nullable().optional(),
});
const MaintenanceOutput = z.object({
  id: z.string().uuid(), tenantId: z.string().uuid(), assetId: z.string().uuid(),
  title: z.string(), scheduledAt: z.date().transform((d) => d.toISOString()),
  notes: z.string().nullable(),
  createdAt: z.date().transform((d) => d.toISOString()),
  updatedAt: z.date().transform((d) => d.toISOString()),
});
const TicketLinkOutput = z.object({
  id: z.string().uuid(), assetId: z.string().uuid().nullable(), contractId: z.string().uuid().nullable(),
});

async function resolveTenant(slug: string): Promise<string> {
  const org = await getOrganizationBySlug(slug);
  if (!org || !org.activeModules.includes('crm') || !org.activeModules.includes('itsm') || !org.activeModules.includes('msp_crm')) {
    throw new TRPCError({ code: 'NOT_FOUND', message: 'IT/MSP CRM not available' });
  }
  return org.id;
}

function requireAssetPermission(permissions: readonly string[]): void {
  if (!hasPermission(permissions, 'itsm.asset.manage')) {
    throw new TRPCError({ code: 'FORBIDDEN', message: 'ITSM asset permission required' });
  }
}

async function requireAccount(db: HubDb, tenantId: string, id: string): Promise<void> {
  if (!await getCrmAccount(db, tenantId, id)) throw new TRPCError({ code: 'BAD_REQUEST', message: 'Invalid customer account' });
}

async function requireAsset(db: HubDb, tenantId: string, id: string) {
  const asset = await getMspAsset(db, tenantId, id);
  if (!asset) throw new TRPCError({ code: 'BAD_REQUEST', message: 'Invalid asset' });
  return asset;
}

export const mspServiceRouter = router({
  assets: router({
    options: strictPermissionProcedure('crm.record.view').input(Tenant)
      .output(z.array(z.object({ id: z.string().uuid(), name: z.string() })))
      .query(async ({ input, ctx }) => {
        requireAssetPermission(ctx.userPermissions);
        const tenantId = await resolveTenant(input.tenantSlug);
        return withTenant(tenantId, (db) => listMspAssetOptions(db, tenantId));
      }),
    list: strictPermissionProcedure('crm.record.view').input(List.extend({ accountId: z.string().uuid().optional() }))
      .output(z.array(AssetOutput)).query(async ({ input, ctx }) => {
        requireAssetPermission(ctx.userPermissions);
        const tenantId = await resolveTenant(input.tenantSlug);
        return withTenant(tenantId, (db) => listMspAssets(db, tenantId, input.accountId, input.limit, input.offset));
      }),
    get: strictPermissionProcedure('crm.record.view').input(Id).output(AssetOutput)
      .query(async ({ input, ctx }) => {
        requireAssetPermission(ctx.userPermissions);
        const tenantId = await resolveTenant(input.tenantSlug);
        return withTenant(tenantId, async (db) => {
          const asset = await getMspAsset(db, tenantId, input.id);
          if (!asset) throw new TRPCError({ code: 'NOT_FOUND' });
          return asset;
        });
      }),
    create: strictPermissionProcedure('crm.record.manage').input(Tenant.merge(AssetFields)).output(AssetOutput)
      .mutation(async ({ input, ctx }) => {
        requireAssetPermission(ctx.userPermissions);
        const tenantId = await resolveTenant(input.tenantSlug);
        return withTenant(tenantId, async (db) => {
          await requireAccount(db, tenantId, input.accountId);
          const asset = await createMspAsset(db, tenantId, {
            accountId: input.accountId, name: input.name, type: input.type, serialNumber: input.serialNumber ?? null,
          });
          await audit(db, { tenantId, actorId: ctx.actorId, action: 'msp.asset.create',
            entityType: 'itsm_asset', entityId: asset.id, payload: { accountId: asset.accountId } });
          return asset;
        });
      }),
    update: strictPermissionProcedure('crm.record.manage').input(Id.merge(AssetFields.partial())).output(AssetOutput)
      .mutation(async ({ input, ctx }) => {
        requireAssetPermission(ctx.userPermissions);
        const tenantId = await resolveTenant(input.tenantSlug);
        return withTenant(tenantId, async (db) => {
          const current = await getMspAsset(db, tenantId, input.id);
          if (!current) throw new TRPCError({ code: 'NOT_FOUND' });
          if (input.accountId !== undefined) {
            await requireAccount(db, tenantId, input.accountId);
            if (await countAssetContractConflicts(db, tenantId, input.id, input.accountId) > 0) {
              throw new TRPCError({ code: 'BAD_REQUEST', message: 'Asset customer conflicts with ticket contract' });
            }
          }
          const patch: Parameters<typeof updateMspAsset>[3] = {};
          if (input.accountId !== undefined) patch.accountId = input.accountId;
          if (input.name !== undefined) patch.name = input.name;
          if (input.type !== undefined) patch.type = input.type;
          if (input.serialNumber !== undefined) patch.serialNumber = input.serialNumber;
          const asset = await updateMspAsset(db, tenantId, input.id, patch);
          if (!asset) throw new TRPCError({ code: 'NOT_FOUND' });
          await audit(db, { tenantId, actorId: ctx.actorId, action: 'msp.asset.update',
            entityType: 'itsm_asset', entityId: asset.id, payload: { fields: Object.keys(patch) } });
          return asset;
        });
      }),
  }),
  maintenance: router({
    list: strictPermissionProcedure('crm.record.view').input(List.extend({ assetId: z.string().uuid().optional() }))
      .output(z.array(MaintenanceOutput)).query(async ({ input, ctx }) => {
        requireAssetPermission(ctx.userPermissions);
        const tenantId = await resolveTenant(input.tenantSlug);
        return withTenant(tenantId, (db) => listMspMaintenance(db, tenantId, input.assetId, input.limit, input.offset));
      }),
    get: strictPermissionProcedure('crm.record.view').input(Id).output(MaintenanceOutput)
      .query(async ({ input, ctx }) => {
        requireAssetPermission(ctx.userPermissions);
        const tenantId = await resolveTenant(input.tenantSlug);
        return withTenant(tenantId, async (db) => {
          const item = await getMspMaintenance(db, tenantId, input.id);
          if (!item) throw new TRPCError({ code: 'NOT_FOUND' });
          return item;
        });
      }),
    create: strictPermissionProcedure('crm.record.manage').input(Tenant.merge(MaintenanceFields)).output(MaintenanceOutput)
      .mutation(async ({ input, ctx }) => {
        requireAssetPermission(ctx.userPermissions);
        const tenantId = await resolveTenant(input.tenantSlug);
        return withTenant(tenantId, async (db) => {
          await requireAsset(db, tenantId, input.assetId);
          const item = await createMspMaintenance(db, tenantId, {
            assetId: input.assetId, title: input.title, scheduledAt: new Date(input.scheduledAt), notes: input.notes ?? null,
          });
          await audit(db, { tenantId, actorId: ctx.actorId, action: 'msp.maintenance.create',
            entityType: 'msp_maintenance', entityId: item.id, payload: { assetId: item.assetId } });
          return item;
        });
      }),
    update: strictPermissionProcedure('crm.record.manage').input(Id.merge(MaintenanceFields.partial())).output(MaintenanceOutput)
      .mutation(async ({ input, ctx }) => {
        requireAssetPermission(ctx.userPermissions);
        const tenantId = await resolveTenant(input.tenantSlug);
        return withTenant(tenantId, async (db) => {
          if (input.assetId !== undefined) await requireAsset(db, tenantId, input.assetId);
          const patch: Parameters<typeof updateMspMaintenance>[3] = {};
          if (input.assetId !== undefined) patch.assetId = input.assetId;
          if (input.title !== undefined) patch.title = input.title;
          if (input.scheduledAt !== undefined) patch.scheduledAt = new Date(input.scheduledAt);
          if (input.notes !== undefined) patch.notes = input.notes;
          const item = await updateMspMaintenance(db, tenantId, input.id, patch);
          if (!item) throw new TRPCError({ code: 'NOT_FOUND' });
          await audit(db, { tenantId, actorId: ctx.actorId, action: 'msp.maintenance.update',
            entityType: 'msp_maintenance', entityId: item.id, payload: { fields: Object.keys(patch) } });
          return item;
        });
      }),
  }),
  tickets: router({
    linkContract: strictPermissionProcedure('itsm.ticket.edit')
      .input(Id.extend({ contractId: z.string().uuid().nullable() }))
      .output(TicketLinkOutput).mutation(async ({ input, ctx }) => {
        if (!hasPermission(ctx.userPermissions, 'crm.record.manage')) {
          throw new TRPCError({ code: 'FORBIDDEN', message: 'CRM management required' });
        }
        const tenantId = await resolveTenant(input.tenantSlug);
        return withTenant(tenantId, async (db) => {
          const ticket = await getMspTicketForUpdate(db, tenantId, input.id);
          if (!ticket) throw new TRPCError({ code: 'NOT_FOUND' });
          if (input.contractId) {
            const contract = await getMspContract(db, tenantId, input.contractId);
            if (!contract) throw new TRPCError({ code: 'BAD_REQUEST', message: 'Invalid contract' });
            if (ticket.assetId) {
              const asset = await requireAsset(db, tenantId, ticket.assetId);
              if (asset.accountId && asset.accountId !== contract.accountId) {
                throw new TRPCError({ code: 'BAD_REQUEST', message: 'Asset and contract customer differ' });
              }
            }
          }
          const updated = await setMspTicketContract(db, tenantId, input.id, input.contractId);
          if (!updated) throw new TRPCError({ code: 'NOT_FOUND' });
          await audit(db, { tenantId, actorId: ctx.actorId, action: 'msp.ticket.contract',
            entityType: 'itsm_ticket', entityId: updated.id,
            payload: { fromContractId: ticket.contractId, toContractId: updated.contractId } });
          return { id: updated.id, assetId: updated.assetId, contractId: updated.contractId };
        });
      }),
  }),
});
