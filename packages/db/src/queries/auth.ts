import { and, eq, sql as drizzleSql } from 'drizzle-orm';
import { getDb } from '../client.js';
import { auditLog, organization, membership, role, user } from '../schema/index.js';

export interface AuthUserInput {
  authUserId: string;
  email: string;
  name?: string | null;
  locale?: 'en' | 'es' | 'de';
}

export interface UserTenantAccess {
  userId: string;
  tenantId: string;
  tenantSlug: string;
  tenantName: string;
  roleId: string | null;
  roleName: string | null;
  permissions: string[];
}

export async function upsertHubUserFromAuth(input: AuthUserInput) {
  const db = getDb();
  const email = input.email.trim().toLowerCase();

  const byAuth = await db.select().from(user).where(eq(user.authUserId, input.authUserId)).limit(1);
  if (byAuth[0]) {
    const [updated] = await db
      .update(user)
      .set({
        email,
        name: input.name ?? byAuth[0].name,
        locale: input.locale ?? (byAuth[0].locale as 'en' | 'es' | 'de'),
        updatedAt: new Date(),
      })
      .where(eq(user.id, byAuth[0].id))
      .returning();
    return updated!;
  }

  const byEmail = await db.select().from(user).where(eq(user.email, email)).limit(1);
  if (byEmail[0]) {
    const [linked] = await db
      .update(user)
      .set({
        authUserId: input.authUserId,
        name: input.name ?? byEmail[0].name,
        locale: input.locale ?? (byEmail[0].locale as 'en' | 'es' | 'de'),
        updatedAt: new Date(),
      })
      .where(eq(user.id, byEmail[0].id))
      .returning();
    return linked!;
  }

  const [created] = await db
    .insert(user)
    .values({
      authUserId: input.authUserId,
      email,
      name: input.name ?? null,
      locale: input.locale ?? 'en',
    })
    .returning();
  return created!;
}

export async function findHubUserByAuthId(authUserId: string) {
  const db = getDb();
  const rows = await db.select().from(user).where(eq(user.authUserId, authUserId)).limit(1);
  return rows[0] ?? null;
}

/**
 * Global server-side lookup used only after a verified Supabase Auth identity is established.
 * RLS on membership is intentionally bypassed by the server DB role here so we can discover the
 * caller's own memberships; authorization is still constrained to rows matching userId.
 */
export async function listUserTenantAccess(userId: string): Promise<UserTenantAccess[]> {
  const db = getDb();
  const rows = await db
    .select({
      userId: membership.userId,
      tenantId: organization.id,
      tenantSlug: organization.slug,
      tenantName: organization.name,
      roleId: role.id,
      roleName: role.name,
      permissions: role.permissions,
    })
    .from(membership)
    .innerJoin(organization, eq(organization.id, membership.tenantId))
    .leftJoin(role, eq(role.id, membership.roleId))
    .where(and(eq(membership.userId, userId), eq(membership.status, 'active')));

  return rows.map((r) => ({
    ...r,
    permissions: r.permissions ?? [],
  }));
}

export async function getUserTenantAccess(userId: string, tenantSlug: string): Promise<UserTenantAccess | null> {
  const all = await listUserTenantAccess(userId);
  return all.find((x) => x.tenantSlug === tenantSlug) ?? null;
}

export async function createOrganizationForUser(input: {
  userId: string;
  name: string;
  slug: string;
  industry: string;
  activeModules: string[];
  locale: 'en' | 'es' | 'de';
}): Promise<{ tenantId: string; tenantSlug: string }> {
  const db = getDb();
  return db.transaction(async (tx) => {
    // Serialize first-workspace provisioning per authenticated Hub user. The outer route check is
    // not sufficient against double-click/retry races.
    await tx.execute(drizzleSql`SELECT pg_advisory_xact_lock(hashtextextended(${input.userId}, 0))`);
    const existingMembership = await tx
      .select({ id: membership.id })
      .from(membership)
      .where(and(eq(membership.userId, input.userId), eq(membership.status, 'active')))
      .limit(1);
    if (existingMembership[0]) {
      throw new Error('user_already_has_organization');
    }

    const [org] = await tx
      .insert(organization)
      .values({
        name: input.name.trim(),
        slug: input.slug,
        industry: input.industry,
        activeModules: input.activeModules,
      })
      .returning();

    if (!org) throw new Error('organization insert failed');

    // FORCE RLS applies to role/membership/audit_log, so establish tenant context in this tx.
    await tx.execute(drizzleSql`SELECT set_config('app.tenant_id', ${org.id}, true)`);

    const [ownerRole] = await tx
      .insert(role)
      .values({ tenantId: org.id, name: 'Owner', permissions: ['*'] })
      .returning();

    if (!ownerRole) throw new Error('owner role insert failed');

    await tx.insert(membership).values({
      tenantId: org.id,
      userId: input.userId,
      roleId: ownerRole.id,
      status: 'active',
    });

    await tx
      .update(user)
      .set({ locale: input.locale, updatedAt: new Date() })
      .where(eq(user.id, input.userId));

    await tx.insert(auditLog).values({
      tenantId: org.id,
      actorId: input.userId,
      action: 'organization.create',
      entityType: 'organization',
      entityId: org.id,
      payload: { industry: input.industry, activeModules: input.activeModules },
    });

    return { tenantId: org.id, tenantSlug: org.slug };
  });
}

export async function setUserLocale(userId: string, locale: 'en' | 'es' | 'de'): Promise<void> {
  const db = getDb();
  await db.update(user).set({ locale, updatedAt: new Date() }).where(eq(user.id, userId));
}
