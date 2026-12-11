'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { hubConfig } from '@hub/core';
import { toggleOrganizationModule } from '@hub/db';
import { requireTenantAccess } from '../authorize';

const ToggleModuleInput = z.object({
  tenantSlug: z.string().min(1),
  moduleId: z.string().refine((id) => hubConfig.moduleRegistry.modules.some((module) => module.id === id)),
  activate: z.enum(['0', '1']),
});

export async function toggleModuleAction(formData: FormData): Promise<void> {
  const input = ToggleModuleInput.parse({
    tenantSlug: formData.get('tenantSlug'),
    moduleId: formData.get('moduleId'),
    activate: formData.get('activate'),
  });
  const session = await requireTenantAccess(input.tenantSlug, 'platform.marketplace.manage');
  await toggleOrganizationModule({
    tenantId: session.tenantId,
    moduleId: input.moduleId,
    activate: input.activate === '1',
    actorId: session.actorId,
    moduleDependencies: hubConfig.moduleRegistry.modules.map(({ id, dependsOn }) => ({ id, dependsOn })),
  });
  revalidatePath(`/app/${session.tenantSlug}`, 'layout');
}
