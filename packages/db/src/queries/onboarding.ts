import { randomUUID } from 'node:crypto';
import { and, eq, sql } from 'drizzle-orm';
import { getServiceDb } from '../client.js';
import { audit } from '../audit.js';
import { user } from '../schema/user.js';
import { membership } from '../schema/membership.js';
import { organization } from '../schema/organization.js';
import { role } from '../schema/role.js';
import type { SupabaseMembership } from './auth.js';

export interface OrganizationRegistration {
  /** Identity and email must come from a server-verified Supabase user. */
  authUserId: string;
  email: string;
  name: string;
  /** Industry and modules must be validated against the server's configuration. */
  industry: string;
  activeModules: string[];
}

/**
 * Creates the first company for a verified identity using the service connection.
 * The advisory lock serializes retries across application instances. Existing identity
 * assignments are returned only when unambiguous and active, and are never reassigned.
 */
export async function provisionOrganizationForUser(input: OrganizationRegistration): Promise<SupabaseMembership> {
  return getServiceDb().transaction(async (tx) => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${input.authUserId}, 0))`);

    const existing = await tx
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
      .where(and(eq(user.provider, 'supabase'), eq(user.providerAccountId, input.authUserId)))
      .limit(2);

    if (existing.length > 0) {
      const assigned = existing[0]!;
      if (
        existing.length !== 1 || assigned.membershipStatus !== 'active' ||
        assigned.organizationStatus !== 'active' || assigned.roleId === null ||
        assigned.tenantId === null || assigned.tenantSlug === null || assigned.permissions === null
      ) {
        throw new Error('Existing account cannot be provisioned');
      }
      return {
        actorId: assigned.actorId,
        tenantId: assigned.tenantId,
        tenantSlug: assigned.tenantSlug,
        permissions: assigned.permissions,
      };
    }

    const actorId = randomUUID();
    const tenantId = randomUUID();
    const roleId = randomUUID();
    const tenantSlug = `workspace-${tenantId}`;
    const permissions = ['*'];

    await tx.execute(sql`SELECT set_config('app.tenant_id', ${tenantId}, true)`);
    await tx.insert(user).values({
      id: actorId,
      email: input.email,
      provider: 'supabase',
      providerAccountId: input.authUserId,
    });
    await tx.insert(organization).values({
      id: tenantId,
      name: input.name,
      slug: tenantSlug,
      industry: input.industry,
      activeModules: input.activeModules,
    });
    await tx.insert(role).values({ id: roleId, tenantId, name: 'Owner', permissions });
    await tx.insert(membership).values({ tenantId, userId: actorId, roleId });
    await audit(tx, {
      tenantId,
      actorId,
      action: 'organization.create',
      entityType: 'organization',
      entityId: tenantId,
      payload: { industry: input.industry, activeModules: input.activeModules },
    });

    return { actorId, tenantId, tenantSlug, permissions };
  });
}
