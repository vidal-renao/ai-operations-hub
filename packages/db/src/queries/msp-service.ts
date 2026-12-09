import { and, asc, desc, eq, ne } from 'drizzle-orm';
import type { HubDb } from '../client.js';
import { itsmAsset, itsmTicket } from '../schema/itsm.js';
import { mspContract } from '../schema/msp-crm.js';
import { mspMaintenance } from '../schema/msp-service.js';
import type { ItsmAsset, ItsmTicket } from '../schema/itsm.js';
import type { MspMaintenance } from '../schema/msp-service.js';

export interface MspAssetFields {
  name: string;
  type: string;
  serialNumber?: string | null;
  accountId: string;
}
export type MspAssetUpdate = Partial<MspAssetFields>;
export interface MspMaintenanceFields {
  assetId: string;
  title: string;
  scheduledAt: Date;
  notes?: string | null;
}

function page(limit: number, offset: number): void {
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100 || !Number.isSafeInteger(offset) || offset < 0) {
    throw new RangeError('Invalid MSP service pagination');
  }
}

export async function listMspAssets(db: HubDb, tenantId: string, accountId: string | undefined, limit = 50, offset = 0): Promise<ItsmAsset[]> {
  page(limit, offset);
  return db.select().from(itsmAsset)
    .where(and(eq(itsmAsset.tenantId, tenantId), ...(accountId ? [eq(itsmAsset.accountId, accountId)] : [])))
    .orderBy(asc(itsmAsset.name), asc(itsmAsset.id)).limit(limit).offset(offset);
}

export async function listMspAssetOptions(db: HubDb, tenantId: string): Promise<Array<{ id: string; name: string }>> {
  return db.select({ id: itsmAsset.id, name: itsmAsset.name }).from(itsmAsset)
    .where(eq(itsmAsset.tenantId, tenantId)).orderBy(asc(itsmAsset.name), asc(itsmAsset.id));
}

export async function getMspAsset(db: HubDb, tenantId: string, id: string): Promise<ItsmAsset | null> {
  const rows = await db.select().from(itsmAsset)
    .where(and(eq(itsmAsset.tenantId, tenantId), eq(itsmAsset.id, id))).limit(1);
  return rows[0] ?? null;
}

export async function createMspAsset(db: HubDb, tenantId: string, fields: MspAssetFields): Promise<ItsmAsset> {
  const rows = await db.insert(itsmAsset).values({ tenantId, ...fields }).returning();
  if (!rows[0]) throw new Error('createMspAsset: insert returned no row');
  return rows[0];
}

export async function updateMspAsset(db: HubDb, tenantId: string, id: string, patch: MspAssetUpdate): Promise<ItsmAsset | null> {
  const rows = await db.update(itsmAsset).set({ ...patch, updatedAt: new Date() })
    .where(and(eq(itsmAsset.tenantId, tenantId), eq(itsmAsset.id, id))).returning();
  return rows[0] ?? null;
}

/** Existing ticket links that would conflict with a changed customer assignment. */
export async function countAssetContractConflicts(db: HubDb, tenantId: string, assetId: string, accountId: string): Promise<number> {
  const rows = await db.select({ ticketId: itsmTicket.id }).from(itsmTicket)
    .innerJoin(mspContract, and(eq(itsmTicket.contractId, mspContract.id), eq(itsmTicket.tenantId, mspContract.tenantId)))
    .where(and(eq(itsmTicket.tenantId, tenantId), eq(itsmTicket.assetId, assetId), ne(mspContract.accountId, accountId)))
    .limit(1);
  return rows.length;
}

export async function listMspMaintenance(db: HubDb, tenantId: string, assetId: string | undefined, limit = 50, offset = 0): Promise<MspMaintenance[]> {
  page(limit, offset);
  return db.select().from(mspMaintenance)
    .where(and(eq(mspMaintenance.tenantId, tenantId), ...(assetId ? [eq(mspMaintenance.assetId, assetId)] : [])))
    .orderBy(desc(mspMaintenance.scheduledAt), desc(mspMaintenance.id)).limit(limit).offset(offset);
}

export async function getMspMaintenance(db: HubDb, tenantId: string, id: string): Promise<MspMaintenance | null> {
  const rows = await db.select().from(mspMaintenance)
    .where(and(eq(mspMaintenance.tenantId, tenantId), eq(mspMaintenance.id, id))).limit(1);
  return rows[0] ?? null;
}

export async function createMspMaintenance(db: HubDb, tenantId: string, fields: MspMaintenanceFields): Promise<MspMaintenance> {
  const rows = await db.insert(mspMaintenance).values({ tenantId, ...fields }).returning();
  if (!rows[0]) throw new Error('createMspMaintenance: insert returned no row');
  return rows[0];
}

export async function updateMspMaintenance(db: HubDb, tenantId: string, id: string, patch: Partial<MspMaintenanceFields>): Promise<MspMaintenance | null> {
  const rows = await db.update(mspMaintenance).set({ ...patch, updatedAt: new Date() })
    .where(and(eq(mspMaintenance.tenantId, tenantId), eq(mspMaintenance.id, id))).returning();
  return rows[0] ?? null;
}

export async function getMspTicket(db: HubDb, tenantId: string, id: string): Promise<ItsmTicket | null> {
  const rows = await db.select().from(itsmTicket)
    .where(and(eq(itsmTicket.tenantId, tenantId), eq(itsmTicket.id, id))).limit(1);
  return rows[0] ?? null;
}

export async function getMspTicketForUpdate(db: HubDb, tenantId: string, id: string): Promise<ItsmTicket | null> {
  const rows = await db.select().from(itsmTicket)
    .where(and(eq(itsmTicket.tenantId, tenantId), eq(itsmTicket.id, id))).limit(1).for('update');
  return rows[0] ?? null;
}

export async function setMspTicketContract(db: HubDb, tenantId: string, id: string, contractId: string | null): Promise<ItsmTicket | null> {
  const rows = await db.update(itsmTicket).set({ contractId, updatedAt: new Date() })
    .where(and(eq(itsmTicket.tenantId, tenantId), eq(itsmTicket.id, id))).returning();
  return rows[0] ?? null;
}
