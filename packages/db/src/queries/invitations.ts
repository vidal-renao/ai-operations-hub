import { and, count, desc, eq, gt, lte, sql } from 'drizzle-orm';
import { audit } from '../audit.js';
import type { HubDb } from '../client.js';
import {
  invitationState, planInvite, planMemberChange, planRevoke,
  type Decision, type DenyCode, type InvitationState, type InviteInput, type MemberChange,
} from '../invitations/plan.js';
import { invitation, type Invitation } from '../schema/invitation.js';
import { membership } from '../schema/membership.js';
import { role } from '../schema/role.js';
import { user } from '../schema/user.js';
import { DEFAULT_INVITATION_MAX_PENDING as DEFAULT_PENDING, DEFAULT_INVITATION_TTL_DAYS as DEFAULT_TTL } from '../settings/plan.js';
import { getInvitationPolicy } from './org-settings.js';

/**
 * Invitation and member-management repositories (spec 0011, T-0701 task 3).
 * Every function runs inside withTenant(): it gathers the facts, applies the pure rules of
 * `invitations/plan.ts`, writes and audits in the SAME transaction. All queries filter by
 * tenant_id explicitly (the app role has BYPASSRLS). Audit payloads never contain the email.
 */

/** Default invitation lifetime. Implementation default NOT fixed by the spec — see OQ-026. */
// Defaults live in settings/plan.ts (single source, spec 0015); names kept for existing callers.
export const DEFAULT_INVITATION_TTL_DAYS = DEFAULT_TTL;
export const DEFAULT_MAX_PENDING_INVITATIONS = DEFAULT_PENDING;
/** Implementation default, not fixed by the spec — see OQ-026. */
export const DEFAULT_MAX_INVITATIONS_PER_MINUTE = 10;

/** A rule of spec 0011 denied the operation. Routers map `code` to the matching TRPCError code. */
export class InvitationDeniedError extends Error {
  constructor(readonly code: DenyCode, readonly reason: string) {
    super(`${code}: ${reason}`);
    this.name = 'InvitationDeniedError';
  }
}

/** The caller. `userId` is the hub.user id (null when unknown, e.g. a service); permissions come from the verified session. */
export interface InvitationActor {
  readonly userId: string | null;
  readonly permissions: readonly string[];
}

function assertAllowed(decision: Decision): void {
  if (!decision.ok) throw new InvitationDeniedError(decision.code, decision.reason);
}

/**
 * `lock: 'share'` is used when the role is about to be ASSIGNED (invitation, role change): it makes
 * the role editor's delete (FOR UPDATE, spec 0012 FR-ROL-09) wait for this transaction and then see
 * the new usage, so a role is never deleted under a freshly assigned member or invitation.
 */
async function roleInTenant(
  db: HubDb, tenantId: string, roleId: string, lock?: 'share',
): Promise<{ id: string; name: string; permissions: string[] } | null> {
  const query = db.select({ id: role.id, name: role.name, permissions: role.permissions }).from(role)
    .where(and(eq(role.tenantId, tenantId), eq(role.id, roleId)));
  const rows = await (lock === 'share' ? query.for('share') : query);
  return rows[0] ?? null;
}

export interface CreateInvitationOptions {
  now?: Date;
  ttlDays?: number;
  maxPending?: number;
  maxPerMinute?: number;
}

export async function createInvitation(
  db: HubDb, tenantId: string, actor: InvitationActor, input: InviteInput, opts: CreateInvitationOptions = {},
): Promise<Invitation> {
  const now = opts.now ?? new Date();
  // Tenant policy (spec 0015); an explicit option still wins (tests, scripts). No saved row = the previous defaults.
  const policy = await getInvitationPolicy(db, tenantId);
  const ttlDays = opts.ttlDays ?? policy.ttlDays;

  // Lazy expiry: an elapsed pending invitation for this email no longer blocks a new one.
  await db.update(invitation).set({ status: 'expired', updatedAt: now })
    .where(and(eq(invitation.tenantId, tenantId), eq(invitation.email, input.email), eq(invitation.status, 'pending'), lte(invitation.expiresAt, now)));

  const targetRole = await roleInTenant(db, tenantId, input.roleId, 'share');
  const member = await db.select({ id: membership.id }).from(membership)
    .innerJoin(user, eq(user.id, membership.userId))
    .where(and(eq(membership.tenantId, tenantId), eq(membership.status, 'active'), eq(user.email, input.email)));
  const pending = await db.select({ email: invitation.email }).from(invitation)
    .where(and(eq(invitation.tenantId, tenantId), eq(invitation.status, 'pending')));

  const [recent] = await db.select({ n: count() }).from(invitation)
    .where(and(eq(invitation.tenantId, tenantId), gt(invitation.createdAt, new Date(now.getTime() - 60_000))));

  assertAllowed(planInvite({
    actor: { permissions: actor.permissions },
    role: targetRole && { id: targetRole.id, permissions: targetRole.permissions },
    tenant: {
      hasActiveMembership: member.length > 0,
      pendingInvitationExists: pending.some((p) => p.email === input.email),
      pendingCount: pending.length,
      createdLastMinute: recent?.n ?? 0,
    },
    maxPending: opts.maxPending ?? policy.maxPending,
    maxPerMinute: opts.maxPerMinute ?? DEFAULT_MAX_INVITATIONS_PER_MINUTE,
  }));

  const inserted = await db.insert(invitation).values({
    tenantId, email: input.email, roleId: input.roleId, expectedEntraTid: input.expectedEntraTid ?? null,
    invitedBy: actor.userId, expiresAt: new Date(now.getTime() + ttlDays * 86_400_000),
  }).onConflictDoNothing().returning();
  const created = inserted[0];
  // The partial unique index caught a concurrent invitation for the same email.
  if (!created) throw new InvitationDeniedError('CONFLICT', 'already_invited');

  await audit(db, {
    tenantId, ...(actor.userId ? { actorId: actor.userId } : {}), action: 'iam.invitation.create',
    entityType: 'invitation', entityId: created.id,
    payload: { roleId: input.roleId, expiresAt: created.expiresAt.toISOString(), hasExpectedTid: input.expectedEntraTid !== undefined },
  });
  return created;
}

export interface InvitationListItem extends Invitation {
  roleName: string | null;
  state: InvitationState;
}

/** Newest first, at most 200. `state` applies lazy expiry without writing. */
export async function listInvitations(db: HubDb, tenantId: string, now: Date = new Date()): Promise<InvitationListItem[]> {
  const rows = await db.select({ inv: invitation, roleName: role.name }).from(invitation)
    .leftJoin(role, and(eq(role.id, invitation.roleId), eq(role.tenantId, tenantId)))
    .where(eq(invitation.tenantId, tenantId))
    .orderBy(desc(invitation.createdAt)).limit(200);
  return rows.map((r) => ({ ...r.inv, roleName: r.roleName, state: invitationState(r.inv, now) }));
}

export async function revokeInvitation(
  db: HubDb, tenantId: string, actor: InvitationActor, invitationId: string, now: Date = new Date(),
): Promise<Invitation> {
  // Lock the row (no join: Postgres needs unqualified names for FOR UPDATE OF), then read the role separately.
  const rows = await db.select().from(invitation)
    .where(and(eq(invitation.tenantId, tenantId), eq(invitation.id, invitationId))).for('update');
  const inv = rows[0];
  if (!inv) throw new InvitationDeniedError('NOT_FOUND', 'invitation_not_found');
  const invRole = inv.roleId ? await roleInTenant(db, tenantId, inv.roleId) : null;
  const found = { inv, rolePermissions: invRole ? invRole.permissions : null };

  const state = invitationState(found.inv, now);
  assertAllowed(planRevoke({
    actor: { permissions: actor.permissions },
    invitation: { status: state === 'usable' ? 'pending' : state, rolePermissions: found.rolePermissions },
  }));

  const updated = await db.update(invitation).set({ status: 'revoked', updatedAt: now })
    .where(and(eq(invitation.tenantId, tenantId), eq(invitation.id, invitationId), eq(invitation.status, 'pending'))).returning();
  const revoked = updated[0];
  if (!revoked) throw new InvitationDeniedError('CONFLICT', 'not_pending');

  await audit(db, {
    tenantId, ...(actor.userId ? { actorId: actor.userId } : {}), action: 'iam.invitation.revoke',
    entityType: 'invitation', entityId: revoked.id, payload: { roleId: revoked.roleId },
  });
  return revoked;
}

export type MemberChangeInput =
  | { type: 'set_role'; roleId: string }
  | { type: 'suspend' }
  | { type: 'reactivate' };

export interface ChangedMember { membershipId: string; userId: string; roleId: string | null; status: string }

/** Change role / suspend / reactivate a member of the tenant (FR-INV-07/08/09/10). */
export async function changeMember(
  db: HubDb, tenantId: string, actor: InvitationActor, membershipId: string, change: MemberChangeInput,
): Promise<ChangedMember> {
  // Lock the tenant's active Owner memberships first, so concurrent demotions serialize and the
  // "last Owner" count below cannot be raced.
  const owners = await db.select({ id: membership.id }).from(membership)
    .where(and(
      eq(membership.tenantId, tenantId), eq(membership.status, 'active'),
      sql`${membership.roleId} IN (SELECT id FROM hub.role WHERE tenant_id = ${tenantId} AND '*' = ANY(permissions))`,
    )).for('update');

  const memberRows = await db.select().from(membership)
    .where(and(eq(membership.tenantId, tenantId), eq(membership.id, membershipId))).for('update');
  const m = memberRows[0];
  if (!m) throw new InvitationDeniedError('NOT_FOUND', 'member_not_found');
  const currentRole = m.roleId ? await roleInTenant(db, tenantId, m.roleId) : null;
  const target = { m, rolePermissions: currentRole ? currentRole.permissions : null };

  let plannedChange: MemberChange;
  let newRoleId: string | null = target.m.roleId;
  if (change.type === 'set_role') {
    const newRole = await roleInTenant(db, tenantId, change.roleId, 'share');
    plannedChange = { type: 'set_role', role: newRole && { id: newRole.id, permissions: newRole.permissions } };
    newRoleId = newRole?.id ?? null;
  } else {
    plannedChange = { type: change.type };
  }

  assertAllowed(planMemberChange({
    actor: { permissions: actor.permissions },
    target: { status: target.m.status, rolePermissions: target.rolePermissions ?? [], roleId: target.m.roleId },
    change: plannedChange,
    activeOwnerCount: owners.length,
  }));

  const set = change.type === 'set_role'
    ? { roleId: newRoleId, updatedAt: new Date() }
    : { status: change.type === 'suspend' ? 'suspended' : 'active', updatedAt: new Date() };
  const updated = await db.update(membership).set(set)
    .where(and(eq(membership.tenantId, tenantId), eq(membership.id, membershipId))).returning();
  const result = updated[0];
  if (!result) throw new InvitationDeniedError('NOT_FOUND', 'member_not_found');

  await audit(db, {
    tenantId, ...(actor.userId ? { actorId: actor.userId } : {}),
    action: change.type === 'set_role' ? 'iam.member.role_change' : change.type === 'suspend' ? 'iam.member.suspend' : 'iam.member.reactivate',
    entityType: 'membership', entityId: result.id,
    payload: change.type === 'set_role'
      ? { userId: result.userId, fromRoleId: target.m.roleId, toRoleId: result.roleId }
      : { userId: result.userId, roleId: result.roleId },
  });
  return { membershipId: result.id, userId: result.userId, roleId: result.roleId, status: result.status };
}

/** Count helper for the admin UI limit hint (tenant-scoped). */
export async function countPendingInvitations(db: HubDb, tenantId: string): Promise<number> {
  const [row] = await db.select({ n: count() }).from(invitation)
    .where(and(eq(invitation.tenantId, tenantId), eq(invitation.status, 'pending')));
  return row?.n ?? 0;
}
