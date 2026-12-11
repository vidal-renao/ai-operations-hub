import { and, eq, sql } from 'drizzle-orm';
import { getDb, withTenant } from '../client.js';
import { membership } from '../schema/membership.js';
import { role } from '../schema/role.js';
import { account, session } from '../schema/auth.js';
import { organization } from '../schema/organization.js';
import { user } from '../schema/user.js';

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

// ── identity + linking (Auth.js adapter, OQ-018 option A) ─────────────────────

export interface AuthUser {
  id: string;
  email: string;
  name: string | null;
  avatarUrl: string | null;
}

const authUserColumns = { id: user.id, email: user.email, name: user.name, avatarUrl: user.avatarUrl };

export async function findUserById(id: string): Promise<AuthUser | null> {
  const rows = await getDb().select(authUserColumns).from(user).where(eq(user.id, id)).limit(1);
  return rows[0] ?? null;
}

/** Case-insensitive email lookup (the IdP may change the case of the address). */
export async function findUserByEmail(email: string): Promise<AuthUser | null> {
  const rows = await getDb().select(authUserColumns).from(user).where(eq(sql`lower(${user.email})`, email.toLowerCase())).limit(1);
  return rows[0] ?? null;
}

export async function findUserIdByAccount(provider: string, providerAccountId: string): Promise<string | null> {
  const rows = await getDb()
    .select({ userId: account.userId })
    .from(account)
    .where(and(eq(account.provider, provider), eq(account.providerAccountId, providerAccountId)))
    .limit(1);
  return rows[0]?.userId ?? null;
}

export async function hasLinkedIdentity(userId: string): Promise<boolean> {
  const rows = await getDb().select({ id: account.id }).from(account).where(eq(account.userId, userId)).limit(1);
  return rows.length > 0;
}

/**
 * Whether the user holds an ACTIVE membership in ANY tenant. Deliberately cross-tenant: it is only
 * used at first login to decide if a pre-existing user may link an IdP identity (OQ-018 A), and it
 * returns a boolean, never tenant data. (The app role has BYPASSRLS; there is no single tenant here.)
 */
export async function hasAnyActiveMembership(userId: string): Promise<boolean> {
  const rows = await getDb()
    .select({ id: membership.id })
    .from(membership)
    .where(and(eq(membership.userId, userId), eq(membership.status, 'active')))
    .limit(1);
  return rows.length > 0;
}

export interface UserTenant {
  slug: string;
  name: string;
  industry: string;
}

/**
 * Tenants where the user holds an ACTIVE membership, for the tenant picker. Cross-tenant by nature
 * (like hasAnyActiveMembership) but it returns only the user's OWN tenants, and only name/slug/industry.
 * The picker is a convenience: every tenant page and procedure re-checks the membership.
 */
export async function listUserTenants(userId: string): Promise<UserTenant[]> {
  return getDb()
    .select({ slug: organization.slug, name: organization.name, industry: organization.industry })
    .from(membership)
    .innerJoin(organization, eq(organization.id, membership.tenantId))
    .where(and(eq(membership.userId, userId), eq(membership.status, 'active')));
}

/**
 * Links an IdP identity to an existing user: the Auth.js `account` row plus `hub.user.provider` /
 * `provider_account_id`, in one transaction. No provider tokens are stored. The unique constraints on
 * both tables make a second user claiming the same identity fail.
 */
export async function linkIdentity(input: { userId: string; provider: string; providerAccountId: string }): Promise<void> {
  await getDb().transaction(async (tx) => {
    await tx.insert(account).values({
      userId: input.userId, type: 'oidc', provider: input.provider, providerAccountId: input.providerAccountId,
    });
    await tx
      .update(user)
      .set({ provider: input.provider, providerAccountId: input.providerAccountId, updatedAt: new Date() })
      .where(eq(user.id, input.userId));
  });
}

// ── session rows (token hashes only) ──────────────────────────────────────────

export async function createSessionRow(input: { userId: string; tokenHash: string; expiresAt: Date }): Promise<void> {
  await getDb().insert(session).values({ userId: input.userId, sessionToken: input.tokenHash, expiresAt: input.expiresAt });
}

export async function getSessionAndUserByTokenHash(
  tokenHash: string,
): Promise<{ session: { userId: string; expiresAt: Date }; user: AuthUser } | null> {
  const rows = await getDb()
    .select({ userId: session.userId, expiresAt: session.expiresAt, ...authUserColumns })
    .from(session)
    .innerJoin(user, eq(user.id, session.userId))
    .where(eq(session.sessionToken, tokenHash))
    .limit(1);
  const r = rows[0];
  if (!r) return null;
  return {
    session: { userId: r.userId, expiresAt: r.expiresAt },
    user: { id: r.id, email: r.email, name: r.name, avatarUrl: r.avatarUrl },
  };
}

export async function updateSessionExpiry(tokenHash: string, expiresAt: Date): Promise<boolean> {
  const rows = await getDb().update(session).set({ expiresAt }).where(eq(session.sessionToken, tokenHash)).returning({ id: session.id });
  return rows.length > 0;
}

export async function deleteSessionByTokenHash(tokenHash: string): Promise<void> {
  await getDb().delete(session).where(eq(session.sessionToken, tokenHash));
}
