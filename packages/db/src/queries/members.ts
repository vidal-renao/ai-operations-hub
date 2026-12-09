import { and, asc, eq } from 'drizzle-orm';
import type { HubDb } from '../client.js';
import { membership } from '../schema/membership.js';
import { role } from '../schema/role.js';
import { user } from '../schema/user.js';

export interface TenantMember {
  membershipId: string;
  userId: string;
  name: string | null;
  email: string;
  status: string;
  roleId: string | null;
  roleName: string | null;
  joinedAt: Date;
}

export interface TenantRole {
  id: string;
  name: string;
  permissions: string[];
}

/**
 * Members of one tenant (read-only admin view, T-0701). Filters by tenant explicitly on
 * the membership and role sides; the runtime role remains subject to RLS. Exposes no auth fields
 * (provider ids, tokens).
 */
export async function listTenantMembers(db: HubDb, tenantId: string): Promise<TenantMember[]> {
  return db
    .select({
      membershipId: membership.id,
      userId: user.id,
      name: user.name,
      email: user.email,
      status: membership.status,
      roleId: membership.roleId,
      roleName: role.name,
      joinedAt: membership.createdAt,
    })
    .from(membership)
    .innerJoin(user, eq(user.id, membership.userId))
    .leftJoin(role, and(eq(role.id, membership.roleId), eq(role.tenantId, tenantId)))
    .where(eq(membership.tenantId, tenantId))
    .orderBy(asc(user.email));
}

export async function listTenantRoles(db: HubDb, tenantId: string): Promise<TenantRole[]> {
  return db
    .select({ id: role.id, name: role.name, permissions: role.permissions })
    .from(role)
    .where(eq(role.tenantId, tenantId))
    .orderBy(asc(role.name));
}
