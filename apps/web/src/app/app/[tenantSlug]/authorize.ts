import { hasPermission } from '@hub/core';
import { notFound, redirect } from 'next/navigation';
import { getSession } from '@/lib/auth';
import type { Session } from '@/lib/auth';

/** Authorize each data entry point because layouts and pages may execute in parallel. */
export async function requireTenantAccess(tenantSlug: string, permission?: string): Promise<Session> {
  const session = await getSession({ tenantSlug });
  if (!session) redirect('/login');
  if (session.tenantSlug !== tenantSlug) notFound();
  if (permission && !hasPermission(session.permissions, permission)) notFound();
  return session;
}
