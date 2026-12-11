import { and, eq } from 'drizzle-orm';
import { getDb, withTenant } from '../client.js';
import { membership } from '../schema/membership.js';
import { role } from '../schema/role.js';
import { session } from '../schema/auth.js';

/**
 * Lookups behind getSession() (T-1053, spec 0009).
 *
 * `hub.session` is global (not @tenant, service-role-only RLS): it is queried through the
 * server DATABASE_URL only. Memberships are @tenant, so they run inside withTenant() and also
 * filter by tenant_id explicitly (the app role has BYPASSRLS).
 */

/** Finds a session by the SHA-256 digest of its token. Expiry is decided by the caller. */
export async function findSessionByTokenHash(tokenHash: string): Promise<{ userId: string; expiresAt: Date } | null> {
  const rows = await getDb()
    .select({ userId: session.userId, expiresAt: session.expiresAt })
    .from(session)
    .where(eq(session.sessionToken, tokenHash))
    .limit(1);
  return rows[0] ?? null;
}

/**
 * Permissions of the user's ACTIVE membership in the tenant: the role's permissions, `[]` when the
 * membership has no role, or `null` when there is no active membership (never `['*']`).
 */
export async function findActiveMemberPermissions(tenantId: string, userId: string): Promise<string[] | null> {
  return withTenant(tenantId, async (db) => {
    const rows = await db
      .select({ permissions: role.permissions })
      .from(membership)
      .leftJoin(role, and(eq(role.id, membership.roleId), eq(role.tenantId, tenantId)))
      .where(and(eq(membership.tenantId, tenantId), eq(membership.userId, userId), eq(membership.status, 'active')))
      .limit(1);
    const row = rows[0];
    if (!row) return null;
    return row.permissions ?? [];
  });
}
