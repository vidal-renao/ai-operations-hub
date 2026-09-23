import { eq } from 'drizzle-orm';
import { getDb, type HubDb } from '../client.js';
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

/** Transaction-scoped variant for audited tenant mutations. */
export async function updateOrganizationModulesInTenant(
  db: HubDb,
  id: string,
  activeModules: string[],
): Promise<void> {
  await db
    .update(organization)
    .set({ activeModules, updatedAt: new Date() })
    .where(eq(organization.id, id));
}
