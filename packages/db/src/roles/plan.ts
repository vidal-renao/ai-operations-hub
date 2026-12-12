import { z } from 'zod';
import { permissionsCover, type Actor } from '../invitations/plan.js';

/**
 * Pure decision rules for the role editor (spec 0012, T-0701b task 1). No I/O: callers pass the
 * facts read inside the tenant transaction (and the permission catalog from `config/rbac.json`,
 * which @hub/db cannot import) and get an allow/deny decision with a tRPC-compatible code and a
 * machine-readable reason. A role holding `*` is the protected Owner role (by content, not name).
 */

export type { Actor };
export type RoleDenyCode = 'BAD_REQUEST' | 'FORBIDDEN' | 'CONFLICT' | 'NOT_FOUND' | 'PRECONDITION_FAILED';
export type RoleDecision = { readonly ok: true } | { readonly ok: false; readonly code: RoleDenyCode; readonly reason: string };

const ALLOW: RoleDecision = { ok: true };
const deny = (code: RoleDenyCode, reason: string): RoleDecision => ({ ok: false, code, reason });

const MANAGE_USERS = 'platform.users.manage';
export const MAX_ROLE_PERMISSIONS = 100;
export const MAX_ROLE_NAME_LENGTH = 60;

/** The state of a role as read (and locked) in the transaction. `version` is `updated_at::text` (microseconds). */
export interface RoleSnapshot {
  readonly id: string;
  readonly name: string;
  readonly permissions: readonly string[];
  readonly version: string;
}

const CONTROL_CHARS = /[\u0000-\u001f\u007f]/;
const PERMISSION_SHAPE = /^[a-z0-9_]+(\.[a-z0-9_]+)*(\.\*)?$|^\*$/;

const NameSchema = z.string().trim().min(1).max(MAX_ROLE_NAME_LENGTH).refine((n) => !CONTROL_CHARS.test(n), 'control characters');
const PermissionsSchema = z.array(z.string().max(100).regex(PERMISSION_SHAPE)).max(MAX_ROLE_PERMISSIONS);

/** Boundary schema. Shape only: catalog membership is checked by the planner (it needs the catalog). */
export const CreateRoleInputSchema = z.object({ name: NameSchema, permissions: PermissionsSchema }).strict();
export type CreateRoleInput = z.output<typeof CreateRoleInputSchema>;

/** The fields of an update, without the "something must change" rule, so a router can extend it with its own keys. */
export const UpdateRoleFieldsSchema = z
  .object({ name: NameSchema.optional(), permissions: PermissionsSchema.optional(), version: z.string().min(1).max(64) })
  .strict();
export const UpdateRoleInputSchema = UpdateRoleFieldsSchema
  .refine((v) => v.name !== undefined || v.permissions !== undefined, 'nothing to change');
export type UpdateRoleInput = z.output<typeof UpdateRoleInputSchema>;

const grantsManageUsers = (permissions: readonly string[]): boolean =>
  permissions.includes('*') || permissions.includes(MANAGE_USERS) || permissions.includes('platform.*');
const isOwnerRole = (permissions: readonly string[]): boolean => permissions.includes('*');
const canManageUsers = (actor: Actor): boolean => grantsManageUsers(actor.permissions);
const norm = (s: string): string => s.trim().toLowerCase();
const sameSet = (a: readonly string[], b: readonly string[]): boolean => a.length === b.length && a.every((x) => b.includes(x));

/**
 * FR-ROL-05. Valid = a catalog key, or `domain.*` for a domain present in the catalog; never `*`; no duplicates.
 * `tolerated` are keys the role already holds: an obsolete one may stay (and be removed) but never be added.
 * Returns the reason, or null when valid.
 */
export function validatePermissions(
  permissions: readonly string[], catalogKeys: readonly string[], tolerated: readonly string[] = [],
): string | null {
  if (permissions.includes('*')) return 'wildcard_not_allowed';
  if (new Set(permissions).size !== permissions.length) return 'duplicate_permission';
  const domains = new Set(catalogKeys.map((k) => k.split('.')[0]));
  for (const p of permissions) {
    if (catalogKeys.includes(p) || tolerated.includes(p)) continue;
    if (p.endsWith('.*') && domains.has(p.slice(0, -2)) && !p.slice(0, -2).includes('.')) continue;
    return 'unknown_permission';
  }
  return null;
}

/** FR-ROL-01/04/05. Permission is checked first so nothing about the tenant leaks to a caller without it. */
export function planCreateRole(ctx: {
  actor: Actor; name: string; permissions: readonly string[];
  catalogKeys: readonly string[]; existingNames: readonly string[];
}): RoleDecision {
  if (!canManageUsers(ctx.actor)) return deny('FORBIDDEN', 'missing_permission');
  const invalid = validatePermissions(ctx.permissions, ctx.catalogKeys);
  if (invalid) return deny('BAD_REQUEST', invalid);
  if (!permissionsCover(ctx.actor.permissions, ctx.permissions)) return deny('FORBIDDEN', 'permission_exceeds_actor');
  if (ctx.existingNames.some((n) => norm(n) === norm(ctx.name))) return deny('CONFLICT', 'name_taken');
  return ALLOW;
}

/** Checks shared by update and delete: permission, existence, Owner protection, no editing a stronger role. */
function guardExistingRole(actor: Actor, role: RoleSnapshot | null): RoleDecision {
  if (!canManageUsers(actor)) return deny('FORBIDDEN', 'missing_permission');
  if (!role) return deny('NOT_FOUND', 'role_not_found');
  if (isOwnerRole(role.permissions)) return deny('FORBIDDEN', 'owner_role_protected');
  if (!permissionsCover(actor.permissions, role.permissions)) return deny('FORBIDDEN', 'role_exceeds_actor');
  return ALLOW;
}

/**
 * FR-ROL-02/03/04/05/07/10. `otherNames` are the names of the OTHER roles of the tenant;
 * `actorHoldsRole` is true when the actor has an active membership with this role.
 */
export function planUpdateRole(ctx: {
  actor: Actor; role: RoleSnapshot | null; input: UpdateRoleInput;
  catalogKeys: readonly string[]; otherNames: readonly string[]; actorHoldsRole: boolean;
}): RoleDecision {
  const guard = guardExistingRole(ctx.actor, ctx.role);
  if (!guard.ok || !ctx.role) return guard;
  const { role, input } = ctx;
  if (input.version !== role.version) return deny('CONFLICT', 'stale_role');

  const nextPermissions = input.permissions ?? role.permissions;
  if (input.permissions) {
    const invalid = validatePermissions(input.permissions, ctx.catalogKeys, role.permissions);
    if (invalid) return deny('BAD_REQUEST', invalid);
    const added = input.permissions.filter((p) => !role.permissions.includes(p));
    if (!permissionsCover(ctx.actor.permissions, added)) return deny('FORBIDDEN', 'permission_exceeds_actor');
  }
  if (input.name !== undefined && ctx.otherNames.some((n) => norm(n) === norm(input.name as string))) return deny('CONFLICT', 'name_taken');

  if (ctx.actorHoldsRole && grantsManageUsers(role.permissions) && !grantsManageUsers(nextPermissions)) {
    return deny('PRECONDITION_FAILED', 'self_lockout');
  }
  const nameSame = input.name === undefined || input.name === role.name;
  const permsSame = input.permissions === undefined || sameSet(input.permissions, role.permissions);
  if (nameSame && permsSame) return deny('CONFLICT', 'unchanged');
  return ALLOW;
}

/** FR-ROL-03/06. `usage` is counted in the same transaction, with the role row locked. */
export function planDeleteRole(ctx: {
  actor: Actor; role: RoleSnapshot | null; usage: { readonly members: number; readonly pendingInvitations: number };
}): RoleDecision {
  const guard = guardExistingRole(ctx.actor, ctx.role);
  if (!guard.ok) return guard;
  if (ctx.usage.members > 0 || ctx.usage.pendingInvitations > 0) return deny('CONFLICT', 'role_in_use');
  return ALLOW;
}
