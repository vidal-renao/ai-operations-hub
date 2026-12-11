import { z } from 'zod';

/**
 * Pure decision rules for invitations and member management (spec 0011, T-0701 task 2).
 * No I/O: callers pass the facts (read inside the tenant transaction) and get an allow/deny
 * decision with a tRPC-compatible code and a machine-readable reason (never PII).
 *
 * `permissionsCover` mirrors `hasPermission` in @hub/core (`*`, `domain.*`, exact keys).
 * It is repeated here because @hub/core depends on @hub/db, not the other way round.
 */

export interface Actor {
  readonly permissions: readonly string[];
}

export interface RoleRef {
  readonly id: string;
  readonly permissions: readonly string[];
}

export type DenyCode = 'FORBIDDEN' | 'CONFLICT' | 'NOT_FOUND' | 'PRECONDITION_FAILED' | 'TOO_MANY_REQUESTS';
export type Decision = { readonly ok: true } | { readonly ok: false; readonly code: DenyCode; readonly reason: string };

const ALLOW: Decision = { ok: true };
const deny = (code: DenyCode, reason: string): Decision => ({ ok: false, code, reason });

const MANAGE_USERS = 'platform.users.manage';

function grants(held: readonly string[], required: string): boolean {
  if (held.includes('*')) return true;
  if (held.includes(required)) return true;
  const domain = required.split('.')[0];
  return domain !== undefined && held.includes(`${domain}.*`);
}

/** True when every permission in `wanted` (wildcards included) is granted by `held`. A narrower key never covers a wider wildcard. */
export function permissionsCover(held: readonly string[], wanted: readonly string[]): boolean {
  return wanted.every((w) => (w === '*' ? held.includes('*') : grants(held, w)));
}

const canManageUsers = (actor: Actor): boolean => grants(actor.permissions, MANAGE_USERS);
const isOwnerPermissions = (permissions: readonly string[]): boolean => permissions.includes('*');

const TENANT_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Boundary schema for the invite form / tRPC input. */
export const InviteInputSchema = z
  .object({
    email: z.string().trim().email().max(254).transform((e) => e.toLowerCase()),
    roleId: z.string().uuid(),
    /** Optional expected Entra directory (OQ-023 A): a real tenant UUID, never `common`. */
    expectedEntraTid: z.string().regex(TENANT_UUID).transform((t) => t.toLowerCase()).optional(),
  })
  .strict();
export type InviteInput = z.output<typeof InviteInputSchema>;

export interface InviteContext {
  readonly actor: Actor;
  /** The requested role, or null when it does not exist in this tenant. */
  readonly role: RoleRef | null;
  readonly tenant: {
    readonly hasActiveMembership: boolean;
    readonly pendingInvitationExists: boolean;
    readonly pendingCount: number;
    /** Invitations created in this tenant in the last 60 s, any status. */
    readonly createdLastMinute: number;
  };
  readonly maxPending: number;
  readonly maxPerMinute: number;
}

/** FR-INV-01/02/03/10/11 and NFR-INV-02. Permission is checked first so nothing about the tenant leaks to a caller without it. */
export function planInvite({ actor, role, tenant, maxPending, maxPerMinute }: InviteContext): Decision {
  if (!canManageUsers(actor)) return deny('FORBIDDEN', 'missing_permission');
  if (!role) return deny('NOT_FOUND', 'role_not_found');
  if (!permissionsCover(actor.permissions, role.permissions)) return deny('FORBIDDEN', 'role_exceeds_actor');
  if (tenant.hasActiveMembership) return deny('CONFLICT', 'already_member');
  if (tenant.pendingInvitationExists) return deny('CONFLICT', 'already_invited');
  if (tenant.pendingCount >= maxPending) return deny('TOO_MANY_REQUESTS', 'pending_limit');
  if (tenant.createdLastMinute >= maxPerMinute) return deny('TOO_MANY_REQUESTS', 'rate_limit');
  return ALLOW;
}

/** FR-INV-04. `rolePermissions` is null when the invited role was deleted (still revocable). */
export function planRevoke(ctx: {
  actor: Actor;
  invitation: { status: string; rolePermissions: readonly string[] | null };
}): Decision {
  if (!canManageUsers(ctx.actor)) return deny('FORBIDDEN', 'missing_permission');
  if (ctx.invitation.rolePermissions && !permissionsCover(ctx.actor.permissions, ctx.invitation.rolePermissions)) {
    return deny('FORBIDDEN', 'role_exceeds_actor');
  }
  if (ctx.invitation.status !== 'pending') return deny('CONFLICT', 'not_pending');
  return ALLOW;
}

export type MemberChange =
  | { readonly type: 'set_role'; readonly role: RoleRef | null }
  | { readonly type: 'suspend' }
  | { readonly type: 'reactivate' };

/** FR-INV-07/08/09/10. "Owner" = a role holding `*`; the last active Owner is protected. */
export function planMemberChange(ctx: {
  actor: Actor;
  target: { status: string; rolePermissions: readonly string[]; roleId?: string | null };
  change: MemberChange;
  /** Active members whose role holds `*`, counted in the same tenant transaction. */
  activeOwnerCount: number;
}): Decision {
  const { actor, target, change, activeOwnerCount } = ctx;
  if (!canManageUsers(actor)) return deny('FORBIDDEN', 'missing_permission');
  if (!permissionsCover(actor.permissions, target.rolePermissions)) return deny('FORBIDDEN', 'target_exceeds_actor');

  let removesOwner = false;
  if (change.type === 'set_role') {
    if (!change.role) return deny('NOT_FOUND', 'role_not_found');
    if (!permissionsCover(actor.permissions, change.role.permissions)) return deny('FORBIDDEN', 'role_exceeds_actor');
    if (target.roleId !== undefined && target.roleId === change.role.id) return deny('CONFLICT', 'unchanged');
    removesOwner = !isOwnerPermissions(change.role.permissions);
  } else if (change.type === 'suspend') {
    if (target.status !== 'active') return deny('CONFLICT', 'not_active');
    removesOwner = true;
  } else if (target.status !== 'suspended') {
    return deny('CONFLICT', 'not_suspended');
  }

  const targetIsActiveOwner = target.status === 'active' && isOwnerPermissions(target.rolePermissions);
  if (removesOwner && targetIsActiveOwner && activeOwnerCount <= 1) return deny('PRECONDITION_FAILED', 'last_owner');
  return ALLOW;
}

export type InvitationState = 'usable' | 'expired' | 'revoked' | 'accepted';

/** Lazy expiry (spec 0011 §2.2): a pending invitation at or past `expiresAt` is expired; no job needed. */
export function invitationState(inv: { status: string; expiresAt: Date }, now: Date): InvitationState {
  if (inv.status === 'revoked') return 'revoked';
  if (inv.status === 'accepted') return 'accepted';
  if (inv.status === 'expired') return 'expired';
  return inv.expiresAt.getTime() > now.getTime() ? 'usable' : 'expired';
}
