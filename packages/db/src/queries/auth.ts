import { and, eq } from 'drizzle-orm';
import { getServiceDb } from '../client.js';
import { user } from '../schema/user.js';
import { membership } from '../schema/membership.js';
import { organization } from '../schema/organization.js';
import { role } from '../schema/role.js';

export interface SupabaseMembership {
  actorId: string;
  tenantId: string;
  tenantSlug: string;
  permissions: readonly string[];
}

/**
 * Resolves a verified Supabase identity through the service connection.
 * Every membership counts toward the single-company restriction, including inactive ones.
 */
export async function getSupabaseMembership(authUserId: string): Promise<SupabaseMembership | null> {
  const rows = await getServiceDb()
    .select({
      actorId: user.id,
      tenantId: membership.tenantId,
      tenantSlug: organization.slug,
      permissions: role.permissions,
      membershipStatus: membership.status,
      organizationStatus: organization.status,
      roleId: role.id,
    })
    .from(user)
    .leftJoin(membership, eq(membership.userId, user.id))
    .leftJoin(organization, eq(organization.id, membership.tenantId))
    .leftJoin(role, and(eq(role.id, membership.roleId), eq(role.tenantId, membership.tenantId)))
    .where(and(eq(user.provider, 'supabase'), eq(user.providerAccountId, authUserId)))
    .limit(2);

  // Left joins preserve missing memberships and duplicate identities for this check.
  if (rows.length !== 1) return null;
  const row = rows[0]!;
  if (
    row.membershipStatus !== 'active' || row.organizationStatus !== 'active' ||
    row.tenantId === null || row.tenantSlug === null || row.roleId === null || row.permissions === null
  ) {
    return null;
  }

  return {
    actorId: row.actorId,
    tenantId: row.tenantId,
    tenantSlug: row.tenantSlug,
    permissions: row.permissions,
  };
}
