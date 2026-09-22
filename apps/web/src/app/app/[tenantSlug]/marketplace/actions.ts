'use server';

import { revalidatePath } from 'next/cache';
import { hasPermission, hubConfig } from '@hub/core';
import {
  audit,
  getOrganizationBySlug,
  updateOrganizationModulesInTenant,
  withTenant,
} from '@hub/db';
import { getSession } from '@/lib/auth';

export async function toggleModuleAction(formData: FormData): Promise<void> {
  const tenantSlug = String(formData.get('tenantSlug') ?? '');
  const moduleId = String(formData.get('moduleId') ?? '');
  const activate = formData.get('activate') === '1';

  const session = await getSession({ tenantSlug });
  if (!session?.tenantAuthorized || !session.tenantId) throw new Error('Forbidden');
  if (!hasPermission(session.permissions, 'platform.marketplace.manage')) throw new Error('Forbidden');

  const module = hubConfig.moduleRegistry.modules.find((candidate) => candidate.id === moduleId);
  if (!module) throw new Error('Unknown module');

  const tenant = await getOrganizationBySlug(tenantSlug);
  if (!tenant || tenant.id !== session.tenantId) throw new Error('Tenant not found');

  const current = tenant.activeModules;
  const updated = activate
    ? [...new Set([...current, moduleId])]
    : current.filter((id) => id !== moduleId);

  await withTenant(tenant.id, async (db) => {
    await updateOrganizationModulesInTenant(db, tenant.id, updated);
    await audit(db, {
      tenantId: tenant.id,
      actorId: session.actorId,
      action: activate ? 'platform.module.activate' : 'platform.module.deactivate',
      entityType: 'organization',
      entityId: tenant.id,
      payload: { moduleId },
    });
  });

  revalidatePath(`/app/${tenantSlug}`, 'layout');
}
