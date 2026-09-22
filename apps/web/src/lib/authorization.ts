import { notFound, redirect } from 'next/navigation';
import { hasPermission } from '@hub/core';
import { getSession } from './auth';

export async function requireTenantPermission(tenantSlug: string, permission: string) {
  const session = await getSession({ tenantSlug });
  if (!session) {
    redirect(`/login?next=${encodeURIComponent(`/app/${tenantSlug}/dashboard`)}`);
  }
  if (!session.tenantAuthorized || !session.tenantId) notFound();
  if (!hasPermission(session.permissions, permission)) notFound();
  return session;
}
