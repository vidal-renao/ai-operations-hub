import { z } from 'zod';
import { permissionsCover, type Actor } from '../invitations/plan.js';

/**
 * Pure decision rules for organisation settings (spec 0015, T-0702a task 2). No I/O: callers pass the
 * facts read inside the tenant transaction and get an allow/deny decision with a tRPC-compatible code
 * and a machine-readable reason. Only the name and the invitation policy are editable (FR-ORG-02):
 * every other organisation field is rejected by the strict schemas.
 */

export type { Actor };
export type SettingsDenyCode = 'FORBIDDEN' | 'CONFLICT' | 'NOT_FOUND';
export type SettingsDecision = { readonly ok: true } | { readonly ok: false; readonly code: SettingsDenyCode; readonly reason: string };

const ALLOW: SettingsDecision = { ok: true };
const deny = (code: SettingsDenyCode, reason: string): SettingsDecision => ({ ok: false, code, reason });

export const MAX_ORG_NAME_LENGTH = 80;
export const MIN_INVITATION_TTL_DAYS = 1;
export const MAX_INVITATION_TTL_DAYS = 30;
export const MIN_INVITATION_MAX_PENDING = 1;
export const MAX_INVITATION_MAX_PENDING = 500;
/** Used when the tenant has no `org_setting` row. Same values the code used before T-0702a. */
export const DEFAULT_INVITATION_TTL_DAYS = 14;
export const DEFAULT_INVITATION_MAX_PENDING = 100;
/** `version` of a tenant that has never saved a policy (no row yet). */
export const NO_SETTINGS_VERSION = 'none';

const ADMIN = 'platform.admin';
const MANAGE_USERS = 'platform.users.manage';
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/;

const NameSchema = z.string().trim().min(1).max(MAX_ORG_NAME_LENGTH).refine((n) => !CONTROL_CHARS.test(n), 'control characters');

/** `expectedName` is the name the editor saw: a different current name means someone renamed meanwhile (stale). */
export const UpdateOrgNameFieldsSchema = z.object({ name: NameSchema, expectedName: z.string().max(200) }).strict();
export const UpdateOrgNameInputSchema = UpdateOrgNameFieldsSchema;
export type UpdateOrgNameInput = z.output<typeof UpdateOrgNameInputSchema>;

export const UpdateInvitationPolicyFieldsSchema = z.object({
  ttlDays: z.number().int().min(MIN_INVITATION_TTL_DAYS).max(MAX_INVITATION_TTL_DAYS),
  maxPending: z.number().int().min(MIN_INVITATION_MAX_PENDING).max(MAX_INVITATION_MAX_PENDING),
  /** `updated_at::text` of the row the editor saw (microseconds), or `none` when there was no row. */
  version: z.string().min(1).max(64),
}).strict();
export const UpdateInvitationPolicyInputSchema = UpdateInvitationPolicyFieldsSchema;
export type UpdateInvitationPolicyInput = z.output<typeof UpdateInvitationPolicyInputSchema>;

export interface InvitationPolicy { readonly ttlDays: number; readonly maxPending: number }

const canAdmin = (actor: Actor): boolean => permissionsCover(actor.permissions, [ADMIN]);

/** FR-ORG-01/04. Permission first, so a caller without it learns nothing about the current name. */
export function planUpdateOrgName(ctx: { actor: Actor; currentName: string; expectedName: string; newName: string }): SettingsDecision {
  if (!canAdmin(ctx.actor)) return deny('FORBIDDEN', 'missing_permission');
  if (ctx.currentName !== ctx.expectedName) return deny('CONFLICT', 'stale_settings');
  if (ctx.currentName === ctx.newName) return deny('CONFLICT', 'unchanged');
  return ALLOW;
}

/**
 * FR-ORG-03/04, OQ-037 A: the policy decides who may enter the tenant, so it needs `platform.admin`
 * AND `platform.users.manage`. Lowering `maxPending` under the current pending count is allowed: it only blocks new invitations.
 */
export function planUpdateInvitationPolicy(ctx: {
  actor: Actor; currentVersion: string; version: string; current: InvitationPolicy; next: InvitationPolicy;
}): SettingsDecision {
  if (!permissionsCover(ctx.actor.permissions, [ADMIN, MANAGE_USERS])) return deny('FORBIDDEN', 'missing_permission');
  if (ctx.currentVersion !== ctx.version) return deny('CONFLICT', 'stale_settings');
  if (ctx.current.ttlDays === ctx.next.ttlDays && ctx.current.maxPending === ctx.next.maxPending) return deny('CONFLICT', 'unchanged');
  return ALLOW;
}
