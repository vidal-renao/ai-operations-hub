'use server';

import { revalidatePath } from 'next/cache';
import { getOrganizationBySlug, updateOrganizationModules } from '@/lib/db';

export async function toggleModuleAction(formData: FormData): Promise<void> {
  const tenantSlug = formData.get('tenantSlug') as string;
  const moduleId   = formData.get('moduleId') as string;
  const activate   = formData.get('activate') === '1';

  const tenant = await getOrganizationBySlug(tenantSlug);
  if (!tenant) throw new Error(`Tenant not found: ${tenantSlug}`);

  const current = tenant.activeModules;
  const updated = activate
    ? [...new Set([...current, moduleId])]
    : current.filter(m => m !== moduleId);

  await updateOrganizationModules(tenant.id, updated);
  revalidatePath(`/app/${tenantSlug}`, 'layout');
}
