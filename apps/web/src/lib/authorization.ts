import { notFound, redirect } from 'next/navigation';
import { hasPermission } from '@hub/core';
import { getSession } from './auth';

export async function requireTenantAccess(tenantSlug: string) {
  const session = await getSession({ tenantSlug });
  if (!session) {
    redirect(`/login?next=${encodeURIComponent(`/app/${tenantSlug}/dashboard`)}`);
  }
  if (!session.tenantAuthorized || !session.tenantId) notFound();
  return session;
}

export async function requireTenantPermission(tenantSlug: string, permission: string) {
  const session = await requireTenantAccess(tenantSlug);
  if (!hasPermission(session.permissions, permission)) notFound();
  return session;
}
