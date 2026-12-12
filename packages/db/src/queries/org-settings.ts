import { eq, sql } from 'drizzle-orm';
import { audit } from '../audit.js';
import type { HubDb } from '../client.js';
import { orgSetting } from '../schema/org-setting.js';
import { organization } from '../schema/organization.js';
import {
  DEFAULT_INVITATION_MAX_PENDING, DEFAULT_INVITATION_TTL_DAYS, NO_SETTINGS_VERSION, planUpdateInvitationPolicy, planUpdateOrgName,
  type InvitationPolicy, type SettingsDecision, type SettingsDenyCode, type UpdateInvitationPolicyInput, type UpdateOrgNameInput,
} from '../settings/plan.js';

/**
 * Organisation settings repositories (spec 0015, T-0702a task 3). Every function runs inside withTenant():
 * it locks the organisation row (serialising edits of one tenant), applies the pure rules of
 * `settings/plan.ts`, writes and audits in the SAME transaction. Queries filter by tenant id explicitly
 * (the app role has BYPASSRLS). No row in `org_setting` = defaults, applied at read time without writing.
 */

/** A rule of spec 0015 denied the operation. Routers map `code` to the matching TRPCError code. */
export class SettingsDeniedError extends Error {
  constructor(readonly code: SettingsDenyCode, readonly reason: string) {
    super(`${code}: ${reason}`);
    this.name = 'SettingsDeniedError';
  }
}

/** The caller. `userId` is the hub.user id (null in demo mode); permissions come from the verified session. */
export interface SettingsActor {
  readonly userId: string | null;
  readonly permissions: readonly string[];
}

export interface OrgSettingsView {
  readonly name: string;
  readonly invitationTtlDays: number;
  readonly invitationMaxPending: number;
  /** `updated_at::text` (microseconds) of the setting row, or `none` when never saved. Send it back on update. */
  readonly version: string;
}

const assertAllowed = (d: SettingsDecision): void => {
  if (!d.ok) throw new SettingsDeniedError(d.code, d.reason);
};

const versionSql = sql<string>`${orgSetting.updatedAt}::text`;

async function lockOrganization(db: HubDb, tenantId: string): Promise<string> {
  const rows = await db.select({ name: organization.name }).from(organization).where(eq(organization.id, tenantId)).for('update');
  if (!rows[0]) throw new SettingsDeniedError('NOT_FOUND', 'org_not_found');
  return rows[0].name;
}

async function readSetting(db: HubDb, tenantId: string): Promise<{ ttlDays: number; maxPending: number; version: string }> {
  const rows = await db.select({
    ttlDays: orgSetting.invitationTtlDays, maxPending: orgSetting.invitationMaxPending, version: versionSql,
  }).from(orgSetting).where(eq(orgSetting.tenantId, tenantId));
  return rows[0] ?? { ttlDays: DEFAULT_INVITATION_TTL_DAYS, maxPending: DEFAULT_INVITATION_MAX_PENDING, version: NO_SETTINGS_VERSION };
}

/** The invitation policy in force (defaults when the tenant never saved one). Read-only; used by `members.invite`. */
export async function getInvitationPolicy(db: HubDb, tenantId: string): Promise<InvitationPolicy> {
  const s = await readSetting(db, tenantId);
  return { ttlDays: s.ttlDays, maxPending: s.maxPending };
}

export async function getOrgSettings(db: HubDb, tenantId: string): Promise<OrgSettingsView> {
  const rows = await db.select({ name: organization.name }).from(organization).where(eq(organization.id, tenantId));
  if (!rows[0]) throw new SettingsDeniedError('NOT_FOUND', 'org_not_found');
  const s = await readSetting(db, tenantId);
  return { name: rows[0].name, invitationTtlDays: s.ttlDays, invitationMaxPending: s.maxPending, version: s.version };
}

export async function updateOrgName(db: HubDb, tenantId: string, actor: SettingsActor, input: UpdateOrgNameInput): Promise<OrgSettingsView> {
  const currentName = await lockOrganization(db, tenantId);
  assertAllowed(planUpdateOrgName({ actor, currentName, expectedName: input.expectedName, newName: input.name }));
  await db.update(organization).set({ name: input.name, updatedAt: new Date() }).where(eq(organization.id, tenantId));
  await audit(db, {
    tenantId, ...(actor.userId ? { actorId: actor.userId } : {}), action: 'iam.org.update',
    entityType: 'organization', entityId: tenantId, payload: { fromName: currentName, toName: input.name },
  });
  return getOrgSettings(db, tenantId);
}

export async function updateInvitationPolicy(
  db: HubDb, tenantId: string, actor: SettingsActor, input: UpdateInvitationPolicyInput,
): Promise<OrgSettingsView> {
  await lockOrganization(db, tenantId);
  const current = await readSetting(db, tenantId);
  const next = { ttlDays: input.ttlDays, maxPending: input.maxPending };
  assertAllowed(planUpdateInvitationPolicy({
    actor, currentVersion: current.version, version: input.version, current: { ttlDays: current.ttlDays, maxPending: current.maxPending }, next,
  }));
  const values = {
    invitationTtlDays: next.ttlDays, invitationMaxPending: next.maxPending,
    updatedBy: actor.userId, updatedAt: sql`clock_timestamp()`,
  };
  await db.insert(orgSetting).values({ tenantId, ...values })
    .onConflictDoUpdate({ target: orgSetting.tenantId, set: values });
  await audit(db, {
    tenantId, ...(actor.userId ? { actorId: actor.userId } : {}), action: 'iam.org.invitation_policy',
    entityType: 'organization', entityId: tenantId,
    payload: { from: { ttlDays: current.ttlDays, maxPending: current.maxPending }, to: next },
  });
  return getOrgSettings(db, tenantId);
}
