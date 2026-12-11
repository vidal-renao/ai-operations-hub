import { eq } from 'drizzle-orm';
import { getServiceDb, withTenant } from '../client.js';
import { audit } from '../audit.js';
import { organization } from '../schema/organization.js';
import type { Organization } from '../schema/organization.js';

export async function getOrganizationBySlug(slug: string): Promise<Organization | null> {
  // Resolve an authorized slug before the caller can open a tenant transaction.
  const db = getServiceDb();
  const rows = await db.select().from(organization).where(eq(organization.slug, slug));
  return rows[0] ?? null;
}

export async function updateOrganizationModules(id: string, activeModules: string[]): Promise<void> {
  await withTenant(id, async (db) => {
    await db
      .update(organization)
      .set({ activeModules, updatedAt: new Date() })
      .where(eq(organization.id, id));
  });
}

export interface ToggleOrganizationModuleInput {
  tenantId: string;
  moduleId: string;
  activate: boolean;
  actorId: string;
  moduleDependencies: readonly { id: string; dependsOn: readonly string[] }[];
}

/** Serialize module changes so concurrent toggles cannot overwrite each other. */
export async function toggleOrganizationModule(input: ToggleOrganizationModuleInput): Promise<void> {
  await withTenant(input.tenantId, async (db) => {
    const rows = await db.select().from(organization)
      .where(eq(organization.id, input.tenantId))
      .for('update')
      .limit(1);
    const tenant = rows[0];
    if (!tenant) throw new Error('Organization not found');

    const activeModules = input.activate
      ? [...new Set([...tenant.activeModules, input.moduleId])]
      : tenant.activeModules.filter((id) => id !== input.moduleId);
    const selected = new Set(activeModules);
    const registry = new Map(input.moduleDependencies.map((module) => [module.id, module.dependsOn]));
    if (!registry.has(input.moduleId)) throw new RangeError('Unknown module');
    for (const moduleId of selected) {
      for (const dependency of registry.get(moduleId) ?? []) {
        if (!selected.has(dependency)) {
          throw new RangeError(`Module ${moduleId} requires ${dependency}`);
        }
      }
    }
    await db.update(organization)
      .set({ activeModules, updatedAt: new Date() })
      .where(eq(organization.id, input.tenantId));
    await audit(db, {
      tenantId: input.tenantId,
      actorId: input.actorId,
      action: input.activate ? 'module.activate' : 'module.deactivate',
      entityType: 'organization',
      entityId: input.tenantId,
      payload: { moduleId: input.moduleId },
    });
  });
}
