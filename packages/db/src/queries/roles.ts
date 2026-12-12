import { and, asc, count, eq, gt, sql } from 'drizzle-orm';
import { audit } from '../audit.js';
import type { HubDb } from '../client.js';
import {
  planCreateRole, planDeleteRole, planUpdateRole,
  type CreateRoleInput, type RoleDecision, type RoleDenyCode, type RoleSnapshot, type UpdateRoleInput,
} from '../roles/plan.js';
import { invitation } from '../schema/invitation.js';
import { membership } from '../schema/membership.js';
import { role } from '../schema/role.js';

/**
 * Role-editor repositories (spec 0012, T-0701b task 2). Every function runs inside withTenant():
 * it gathers the facts, applies the pure rules of `roles/plan.ts`, writes and audits in the SAME
 * transaction. All queries filter by tenant_id explicitly (the app role has BYPASSRLS).
 * The role row is locked FOR UPDATE; role names are serialised per tenant with an advisory lock
 * (the unique index is case-sensitive, the rule is not). Audit payloads carry no personal data.
 */

/** A rule of spec 0012 denied the operation. Routers map `code` to the matching TRPCError code. */
export class RoleDeniedError extends Error {
  constructor(readonly code: RoleDenyCode, readonly reason: string) {
    super(`${code}: ${reason}`);
    this.name = 'RoleDeniedError';
  }
}

/** The caller. `userId` is the hub.user id (null when unknown, e.g. demo mode); permissions come from the verified session. */
export interface RoleActor {
  readonly userId: string | null;
  readonly permissions: readonly string[];
}

export interface RoleWithUsage {
  id: string;
  name: string;
  permissions: string[];
  /** `updated_at` as text with microseconds: send it back on update (FR-ROL-10). */
  version: string;
  /** Memberships (any status) that point at this role. */
  members: number;
  /** Pending invitations that can still be accepted (not expired). */
  pendingInvitations: number;
}

export interface RoleRecord { id: string; name: string; permissions: string[]; version: string }

const assertAllowed = (d: RoleDecision): void => {
  if (!d.ok) throw new RoleDeniedError(d.code, d.reason);
};

const versionSql = sql<string>`${role.updatedAt}::text`;
const toRecord = (r: { id: string; name: string; permissions: string[]; version: string }): RoleRecord =>
  ({ id: r.id, name: r.name, permissions: r.permissions, version: r.version });

/** Serialises role create/rename inside a tenant, so two letter-case variants of a name cannot both be inserted. */
async function lockRoleNames(db: HubDb, tenantId: string): Promise<void> {
  await db.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${`hub.role.names:${tenantId}`}, 0))`);
}

async function allNames(db: HubDb, tenantId: string, exceptId?: string): Promise<string[]> {
  const rows = await db.select({ id: role.id, name: role.name }).from(role).where(eq(role.tenantId, tenantId));
  return rows.filter((r) => r.id !== exceptId).map((r) => r.name);
}

async function lockRole(db: HubDb, tenantId: string, roleId: string): Promise<RoleSnapshot | null> {
  const rows = await db.select({ id: role.id, name: role.name, permissions: role.permissions, version: versionSql })
    .from(role).where(and(eq(role.tenantId, tenantId), eq(role.id, roleId))).for('update');
  return rows[0] ?? null;
}

async function actorHolds(db: HubDb, tenantId: string, actor: RoleActor, roleId: string): Promise<boolean> {
  if (!actor.userId) return false;
  const rows = await db.select({ id: membership.id }).from(membership).where(and(
    eq(membership.tenantId, tenantId), eq(membership.userId, actor.userId), eq(membership.status, 'active'), eq(membership.roleId, roleId),
  ));
  return rows.length > 0;
}

export async function listRolesWithUsage(db: HubDb, tenantId: string, now: Date = new Date()): Promise<RoleWithUsage[]> {
  const roles = await db.select({ id: role.id, name: role.name, permissions: role.permissions, version: versionSql })
    .from(role).where(eq(role.tenantId, tenantId)).orderBy(asc(role.name));
  const members = await db.select({ roleId: membership.roleId, n: count() }).from(membership)
    .where(eq(membership.tenantId, tenantId)).groupBy(membership.roleId);
  const invited = await db.select({ roleId: invitation.roleId, n: count() }).from(invitation)
    .where(and(eq(invitation.tenantId, tenantId), eq(invitation.status, 'pending'), gt(invitation.expiresAt, now))).groupBy(invitation.roleId);
  const m = new Map(members.map((r) => [r.roleId, r.n]));
  const i = new Map(invited.map((r) => [r.roleId, r.n]));
  return roles.map((r) => ({ ...r, members: m.get(r.id) ?? 0, pendingInvitations: i.get(r.id) ?? 0 }));
}

export async function createRole(
  db: HubDb, tenantId: string, actor: RoleActor, input: CreateRoleInput, catalogKeys: readonly string[],
): Promise<RoleRecord> {
  await lockRoleNames(db, tenantId);
  assertAllowed(planCreateRole({
    actor: { permissions: actor.permissions }, name: input.name, permissions: input.permissions,
    catalogKeys, existingNames: await allNames(db, tenantId),
  }));
  const [row] = await db.insert(role).values({ tenantId, name: input.name, permissions: input.permissions })
    .returning({ id: role.id, name: role.name, permissions: role.permissions, version: versionSql });
  if (!row) throw new RoleDeniedError('CONFLICT', 'name_taken');
  await audit(db, {
    tenantId, ...(actor.userId ? { actorId: actor.userId } : {}), action: 'iam.role.create',
    entityType: 'role', entityId: row.id, payload: { name: row.name, permissions: row.permissions },
  });
  return toRecord(row);
}

export async function updateRole(
  db: HubDb, tenantId: string, actor: RoleActor, roleId: string, input: UpdateRoleInput, catalogKeys: readonly string[],
): Promise<RoleRecord> {
  await lockRoleNames(db, tenantId);
  const current = await lockRole(db, tenantId, roleId);
  assertAllowed(planUpdateRole({
    actor: { permissions: actor.permissions }, role: current, input, catalogKeys,
    otherNames: await allNames(db, tenantId, roleId),
    actorHoldsRole: current ? await actorHolds(db, tenantId, actor, roleId) : false,
  }));
  const before = current as RoleSnapshot;
  const nextPermissions = input.permissions ?? [...before.permissions];
  const [row] = await db.update(role)
    .set({ ...(input.name !== undefined ? { name: input.name } : {}), permissions: nextPermissions, updatedAt: sql`clock_timestamp()` })
    .where(and(eq(role.tenantId, tenantId), eq(role.id, roleId)))
    .returning({ id: role.id, name: role.name, permissions: role.permissions, version: versionSql });
  if (!row) throw new RoleDeniedError('NOT_FOUND', 'role_not_found');
  await audit(db, {
    tenantId, ...(actor.userId ? { actorId: actor.userId } : {}), action: 'iam.role.update',
    entityType: 'role', entityId: row.id,
    payload: {
      fromName: before.name, toName: row.name,
      added: nextPermissions.filter((p) => !before.permissions.includes(p)),
      removed: before.permissions.filter((p) => !nextPermissions.includes(p)),
    },
  });
  return toRecord(row);
}

export async function deleteRole(db: HubDb, tenantId: string, actor: RoleActor, roleId: string, now: Date = new Date()): Promise<void> {
  const current = await lockRole(db, tenantId, roleId);
  const [{ n: members } = { n: 0 }] = await db.select({ n: count() }).from(membership)
    .where(and(eq(membership.tenantId, tenantId), eq(membership.roleId, roleId)));
  const [{ n: pendingInvitations } = { n: 0 }] = await db.select({ n: count() }).from(invitation)
    .where(and(eq(invitation.tenantId, tenantId), eq(invitation.roleId, roleId), eq(invitation.status, 'pending'), gt(invitation.expiresAt, now)));
  assertAllowed(planDeleteRole({ actor: { permissions: actor.permissions }, role: current, usage: { members, pendingInvitations } }));
  const before = current as RoleSnapshot;
  const deleted = await db.delete(role).where(and(eq(role.tenantId, tenantId), eq(role.id, roleId))).returning({ id: role.id });
  if (deleted.length === 0) throw new RoleDeniedError('NOT_FOUND', 'role_not_found');
  await audit(db, {
    tenantId, ...(actor.userId ? { actorId: actor.userId } : {}), action: 'iam.role.delete',
    entityType: 'role', entityId: roleId, payload: { name: before.name, permissions: [...before.permissions] },
  });
}
