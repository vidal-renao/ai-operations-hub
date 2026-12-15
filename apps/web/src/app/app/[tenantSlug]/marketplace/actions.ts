'use server';

import { revalidatePath } from 'next/cache';
import { notFound, redirect } from 'next/navigation';
import { z } from 'zod';
import { hubConfig, hasPermission } from '@hub/core';
import { planModuleToggle } from '@hub/modules';
import { getOrganizationBySlug, setOrganizationModules, withTenant } from '@hub/db';
import { getSession } from '@/lib/auth';

const PERMISSION = 'platform.marketplace.manage';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const ToggleInput = z.object({
  tenantSlug: z.string().min(1).max(100),
  moduleId: z.string().min(1).max(100),
  activate: z.enum(['0', '1']),
});

/**
 * Activates/deactivates a module for the tenant the CALLER belongs to.
 * Order matters: validate input → session + membership (foreign/unknown tenant = 404) → permission
 * `platform.marketplace.manage` → dependency rules (pure planner) → one transaction that locks the
 * organisation row, writes `active_modules` and the audit entry (CLAUDE.md security checklist).
 */
export async function toggleModuleAction(formData: FormData): Promise<void> {
  const parsed = ToggleInput.safeParse({
    tenantSlug: formData.get('tenantSlug'),
    moduleId: formData.get('moduleId'),
    activate: formData.get('activate'),
  });
  if (!parsed.success) notFound();
  const { tenantSlug, moduleId } = parsed.data;
  const activate = parsed.data.activate === '1';

  const session = await getSession({ tenantSlug });
  if (!session.authenticated) redirect('/login');
  if (!session.member) notFound();
  if (!hasPermission(session.permissions, PERMISSION)) throw new Error('forbidden');

  const tenant = await getOrganizationBySlug(tenantSlug);
  if (!tenant) notFound();

  const actorId = UUID.test(session.actorId) ? session.actorId : null;
  const result = await withTenant(tenant.id, (db) =>
    setOrganizationModules(
      db, tenant.id, actorId,
      (current) => {
        const plan = planModuleToggle({ registry: hubConfig.moduleRegistry.modules, current, moduleId, activate });
        return plan.ok ? { ok: true, next: plan.next } : { ok: false, detail: `${plan.reason}:${plan.modules.join(',')}` };
      },
      { moduleId, activate },
    ));

  if (!result.ok) {
    const code = result.reason === 'org_not_found' ? 'not_found' : (result.detail ?? 'rejected');
    redirect(`/app/${tenantSlug}/marketplace?error=${encodeURIComponent(code)}`);
  }
  revalidatePath(`/app/${tenantSlug}`, 'layout');
}
