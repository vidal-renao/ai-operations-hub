import { and, desc, eq, ilike, ne, or, sql } from 'drizzle-orm';
import type { HubDb } from '../client.js';
import { getSql } from '../client.js';
import {
  apiKey, embedding, itsmTicket, membership, organization, organizationSettings, role, user,
  type ApiKey, type OrganizationSettings,
} from '../schema/index.js';

export interface TenantMemberRow {
  membershipId: string;
  userId: string;
  email: string;
  name: string | null;
  status: string;
  roleId: string | null;
  roleName: string | null;
  permissions: string[];
}

export async function listTenantMembers(db: HubDb, tenantId: string): Promise<TenantMemberRow[]> {
  const rows = await db
    .select({
      membershipId: membership.id,
      userId: user.id,
      email: user.email,
      name: user.name,
      status: membership.status,
      roleId: role.id,
      roleName: role.name,
      permissions: role.permissions,
    })
    .from(membership)
    .innerJoin(user, eq(user.id, membership.userId))
    .leftJoin(role, eq(role.id, membership.roleId))
    .where(eq(membership.tenantId, tenantId));

  return rows.map((row) => ({ ...row, permissions: row.permissions ?? [] }));
}

export async function listTenantRoles(db: HubDb, tenantId: string) {
  return db.select().from(role).where(eq(role.tenantId, tenantId));
}

export async function createTenantRole(
  db: HubDb,
  input: { tenantId: string; name: string; permissions: string[] },
) {
  const [created] = await db.insert(role).values(input).returning();
  if (!created) throw new Error('role insert returned no row');
  return created;
}

export async function updateTenantRole(
  db: HubDb,
  input: { id: string; tenantId: string; name: string; permissions: string[] },
) {
  const [updated] = await db
    .update(role)
    .set({ name: input.name, permissions: input.permissions, updatedAt: new Date() })
    .where(and(eq(role.id, input.id), eq(role.tenantId, input.tenantId)))
    .returning();
  if (!updated) throw new Error('role not found');
  return updated;
}

export async function deleteTenantRole(db: HubDb, tenantId: string, roleId: string): Promise<boolean> {
  const assigned = await db
    .select({ id: membership.id })
    .from(membership)
    .where(and(eq(membership.tenantId, tenantId), eq(membership.roleId, roleId)))
    .limit(1);
  if (assigned.length > 0) return false;
  const rows = await db
    .delete(role)
    .where(and(eq(role.id, roleId), eq(role.tenantId, tenantId)))
    .returning({ id: role.id });
  return rows.length > 0;
}

export async function addRegisteredUserMembership(
  db: HubDb,
  input: { tenantId: string; email: string; roleId: string },
) {
  const users = await db.select().from(user).where(eq(user.email, input.email.trim().toLowerCase())).limit(1);
  const found = users[0];
  if (!found) return null;

  const validRoles = await db
    .select()
    .from(role)
    .where(and(eq(role.id, input.roleId), eq(role.tenantId, input.tenantId)))
    .limit(1);
  if (!validRoles[0]) throw new Error('invalid role');

  const existing = await db
    .select()
    .from(membership)
    .where(and(eq(membership.tenantId, input.tenantId), eq(membership.userId, found.id)))
    .limit(1);

  if (existing[0]) {
    const [updated] = await db
      .update(membership)
      .set({ roleId: input.roleId, status: 'active', updatedAt: new Date() })
      .where(eq(membership.id, existing[0].id))
      .returning();
    return updated ?? null;
  }

  const [created] = await db
    .insert(membership)
    .values({ tenantId: input.tenantId, userId: found.id, roleId: input.roleId, status: 'active' })
    .returning();
  return created ?? null;
}

export async function updateMembership(
  db: HubDb,
  input: { tenantId: string; membershipId: string; roleId?: string; status?: 'active' | 'suspended' },
) {
  if (input.roleId) {
    const valid = await db
      .select({ id: role.id })
      .from(role)
      .where(and(eq(role.id, input.roleId), eq(role.tenantId, input.tenantId)))
      .limit(1);
    if (!valid[0]) throw new Error('invalid role');
  }

  const patch: { roleId?: string; status?: string; updatedAt: Date } = { updatedAt: new Date() };
  if (input.roleId) patch.roleId = input.roleId;
  if (input.status) patch.status = input.status;

  const [updated] = await db
    .update(membership)
    .set(patch)
    .where(and(eq(membership.id, input.membershipId), eq(membership.tenantId, input.tenantId)))
    .returning();
  if (!updated) throw new Error('membership not found');
  return updated;
}

export async function countOtherActiveOwners(
  db: HubDb,
  tenantId: string,
  membershipId: string,
): Promise<number> {
  const members = await listTenantMembers(db, tenantId);
  return members.filter(
    (m) => m.membershipId !== membershipId && m.status === 'active' && m.permissions.includes('*'),
  ).length;
}

export async function getOrganizationSettings(
  db: HubDb,
  tenantId: string,
): Promise<OrganizationSettings | null> {
  const rows = await db
    .select()
    .from(organizationSettings)
    .where(eq(organizationSettings.tenantId, tenantId))
    .limit(1);
  return rows[0] ?? null;
}

export async function isTenantAiEnabled(db: HubDb, tenantId: string): Promise<boolean> {
  const settings = await getOrganizationSettings(db, tenantId);
  return settings?.aiEnabled ?? true;
}


export async function upsertOrganizationSettings(
  db: HubDb,
  input: {
    tenantId: string;
    displayName: string | null;
    supportEmail: string | null;
    defaultLocale: string;
    timezone: string;
    allowedEmailDomains: string[];
    aiEnabled: boolean;
  },
): Promise<OrganizationSettings> {
  const [row] = await db
    .insert(organizationSettings)
    .values(input)
    .onConflictDoUpdate({
      target: organizationSettings.tenantId,
      set: {
        displayName: input.displayName,
        supportEmail: input.supportEmail,
        defaultLocale: input.defaultLocale,
        timezone: input.timezone,
        allowedEmailDomains: input.allowedEmailDomains,
        aiEnabled: input.aiEnabled,
        updatedAt: new Date(),
      },
    })
    .returning();
  if (!row) throw new Error('settings upsert returned no row');
  return row;
}

export async function updateOrganizationProfile(
  db: HubDb,
  input: { tenantId: string; name: string; region: string },
) {
  const [row] = await db
    .update(organization)
    .set({ name: input.name, region: input.region, updatedAt: new Date() })
    .where(eq(organization.id, input.tenantId))
    .returning();
  if (!row) throw new Error('organization not found');
  return row;
}

export async function listApiKeys(db: HubDb, tenantId: string): Promise<ApiKey[]> {
  return db.select().from(apiKey).where(eq(apiKey.tenantId, tenantId));
}

export async function insertApiKey(
  db: HubDb,
  input: {
    tenantId: string;
    name: string;
    keyPrefix: string;
    keyHash: string;
    scopes: string[];
    expiresAt?: Date | null;
    createdBy: string;
  },
): Promise<ApiKey> {
  const [row] = await db.insert(apiKey).values(input).returning();
  if (!row) throw new Error('api key insert returned no row');
  return row;
}

export async function revokeApiKey(db: HubDb, tenantId: string, id: string): Promise<ApiKey> {
  const [row] = await db
    .update(apiKey)
    .set({ status: 'revoked', updatedAt: new Date() })
    .where(and(eq(apiKey.id, id), eq(apiKey.tenantId, tenantId), ne(apiKey.status, 'revoked')))
    .returning();
  if (!row) throw new Error('api key not found or already revoked');
  return row;
}

export interface AuthenticatedApiKey {
  id: string;
  tenantId: string;
  scopes: string[];
}

/**
 * Server-only bootstrap authentication before tenant context is known.
 * This is the single audited exception to withTenant(): the SECURITY DEFINER function validates
 * hash/status/expiry, returns only the tenant identity + scopes, and atomically updates last_used_at.
 */
export async function authenticateApiKeyHash(keyHash: string): Promise<AuthenticatedApiKey | null> {
  const client = getSql();
  const rows = await client<{ id: string; tenant_id: string; scopes: string[] }[]>`SELECT id, tenant_id, scopes FROM hub.authenticate_api_key(${keyHash})`;
  const row = rows[0];
  return row ? { id: row.id, tenantId: row.tenant_id, scopes: row.scopes } : null;
}

export async function consumeApiRateLimit(
  db: HubDb,
  tenantId: string,
  apiKeyId: string,
  limit = 60,
): Promise<{ allowed: boolean; remaining: number }> {
  const rows = (await db.execute(sql`
    INSERT INTO hub.api_rate_limit (tenant_id, api_key_id, window_start, request_count)
    VALUES (${tenantId}::uuid, ${apiKeyId}::uuid, date_trunc('minute', now()), 1)
    ON CONFLICT (api_key_id, window_start)
    DO UPDATE SET request_count = hub.api_rate_limit.request_count + 1
    RETURNING request_count
  `)) as Array<Record<string, unknown>>;
  const count = Number(rows[0]?.['request_count'] ?? limit + 1);
  return { allowed: count <= limit, remaining: Math.max(0, limit - count) };
}

export interface TenantSearchResult {
  type: 'ticket' | 'document';
  id: string;
  title: string;
  excerpt: string;
  href: string | null;
}

export async function searchTenantContent(
  db: HubDb,
  tenantId: string,
  query: string,
  options: { tickets: boolean; documents: boolean; limit?: number },
): Promise<TenantSearchResult[]> {
  const value = query.trim();
  if (!value) return [];
  const limit = Math.min(Math.max(options.limit ?? 20, 1), 50);
  const results: TenantSearchResult[] = [];

  if (options.tickets) {
    const tickets = await db
      .select()
      .from(itsmTicket)
      .where(and(
        eq(itsmTicket.tenantId, tenantId),
        or(
          ilike(itsmTicket.ticketNumber, `%${value}%`),
          ilike(itsmTicket.title, `%${value}%`),
          ilike(itsmTicket.description, `%${value}%`),
        ),
      ))
      .orderBy(desc(itsmTicket.updatedAt))
      .limit(limit);

    for (const ticket of tickets) {
      results.push({
        type: 'ticket',
        id: ticket.id,
        title: `${ticket.ticketNumber} — ${ticket.title}`,
        excerpt: ticket.description?.slice(0, 220) ?? '',
        href: `/itsm/tickets/${ticket.id}`,
      });
    }
  }

  if (options.documents && results.length < limit) {
    const chunks = await db
      .select()
      .from(embedding)
      .where(and(
        eq(embedding.tenantId, tenantId),
        eq(embedding.sourceType, 'document'),
        ilike(embedding.content, `%${value}%`),
      ))
      .orderBy(desc(embedding.createdAt))
      .limit(limit - results.length);

    for (const chunk of chunks) {
      results.push({
        type: 'document',
        id: chunk.sourceId,
        title: 'Document knowledge',
        excerpt: chunk.content.slice(0, 220),
        href: '/documents',
      });
    }
  }

  return results.slice(0, limit);
}
