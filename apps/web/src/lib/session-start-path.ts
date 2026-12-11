import { hasPermission, hubConfig } from '@hub/core';
import { getOrganizationBySlug } from '@hub/db';
import { resolveNavigation } from '@hub/modules';
import type { Session } from './auth';

/** Select a reachable start screen from the same permission-filtered navigation as the sidebar. */
export async function getSessionStartPath(session: Session): Promise<string | null> {
  const prefix = `/app/${session.tenantSlug}`;
  if (hasPermission(session.permissions, 'platform.dashboard.view')) return `${prefix}/dashboard`;

  const tenant = await getOrganizationBySlug(session.tenantSlug);
  if (!tenant || tenant.id !== session.tenantId) return null;
  const sections = resolveNavigation({
    activeModules: tenant.activeModules,
    userPermissions: session.permissions,
    config: hubConfig,
  });
  const first = sections[0]?.items[0];
  return first ? `${prefix}${first.href}` : null;
}
