import { hasPermission } from '@hub/core';
import { getOrganizationBySlug } from '@hub/db';
import { notFound, redirect } from 'next/navigation';
import { getSession } from '@/lib/auth';

/** What the sector CRM screens need from the caller once access to the tenant is established. */
export interface TenantAccess {
  actorId: string;
  tenantSlug: string;
  permissions: readonly string[];
  tenantId: string;
}

/**
 * Authorize each data entry point because layouts and pages may execute in parallel.
 * Unauthenticated callers go to `/login`; non-members and missing permissions get the same
 * 404 as an unknown tenant, so nothing reveals whether a row or tenant exists (rule 2).
 */
export async function requireTenantAccess(tenantSlug: string, permission?: string): Promise<TenantAccess> {
  const session = await getSession({ tenantSlug });
  if (!session.authenticated) redirect('/login');
  if (!session.member) notFound();
  if (permission && !hasPermission(session.permissions, permission)) notFound();
  const organization = await getOrganizationBySlug(tenantSlug);
  if (!organization) notFound();
  return { actorId: session.actorId, tenantSlug, tenantId: organization.id, permissions: session.permissions };
}
