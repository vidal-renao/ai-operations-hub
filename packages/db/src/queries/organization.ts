import { eq } from 'drizzle-orm';
import { getDb } from '../client.js';
import type { HubDb } from '../client.js';
import { audit } from '../audit.js';
import { organization } from '../schema/organization.js';
import type { Organization } from '../schema/organization.js';

export async function getOrganizationBySlug(slug: string): Promise<Organization | null> {
  const db = getDb();
  const rows = await db.select().from(organization).where(eq(organization.slug, slug));
  return rows[0] ?? null;
}

export async function updateOrganizationModules(id: string, activeModules: string[]): Promise<void> {
  const db = getDb();
  await db
    .update(organization)
    .set({ activeModules, updatedAt: new Date() })
    .where(eq(organization.id, id));
}

export type SetModulesResult =
  | { ok: true; before: string[]; after: string[] }
  | { ok: false; reason: 'org_not_found' | 'rejected'; detail?: string };

/**
 * Marketplace mutation, in ONE transaction (call inside withTenant): locks the organisation row, lets
 * `decide` compute the next module list from the CURRENT one (no lost updates), writes it and audits it.
 */
export async function setOrganizationModules(
  db: HubDb, tenantId: string, actorId: string | null,
  decide: (current: string[]) => { ok: true; next: string[] } | { ok: false; detail: string },
  context: { moduleId: string; activate: boolean },
): Promise<SetModulesResult> {
  const rows = await db.select({ modules: organization.activeModules }).from(organization)
    .where(eq(organization.id, tenantId)).for('update');
  const before = rows[0]?.modules;
  if (!before) return { ok: false, reason: 'org_not_found' };
  const decision = decide(before);
  if (!decision.ok) return { ok: false, reason: 'rejected', detail: decision.detail };
  const after = decision.next;
  if (after.length === before.length && after.every((m, i) => m === before[i])) return { ok: true, before, after };
  await db.update(organization).set({ activeModules: after, updatedAt: new Date() }).where(eq(organization.id, tenantId));
  await audit(db, {
    tenantId, ...(actorId ? { actorId } : {}), action: 'iam.org.modules',
    entityType: 'organization', entityId: tenantId,
    payload: { moduleId: context.moduleId, activate: context.activate, from: before, to: after },
  });
  return { ok: true, before, after };
}
