import { redirect } from 'next/navigation';
import { getSessionStartPath } from '@/lib/session-start-path';
import { requireTenantAccess } from './authorize';

interface Props {
  params: Promise<{ tenantSlug: string }>;
}

/** Tenant root opens the first screen allowed by the verified session. */
export default async function TenantIndex({ params }: Props): Promise<never> {
  const { tenantSlug } = await params;
  const session = await requireTenantAccess(tenantSlug);
  const startPath = await getSessionStartPath(session);
  redirect(startPath ?? '/login?error=permissions');
}
