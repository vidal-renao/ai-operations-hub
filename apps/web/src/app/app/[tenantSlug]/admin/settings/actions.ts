'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import {
  audit, updateOrganizationProfile, upsertOrganizationSettings, withTenant,
} from '@hub/db';
import { requireTenantPermission } from '@/lib/authorization';

const LOCALES = new Set(['en', 'es', 'de']);
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DOMAIN = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i;

export async function saveSettingsAction(formData: FormData): Promise<void> {
  const tenantSlug = String(formData.get('tenantSlug') ?? '');
  const name = String(formData.get('name') ?? '').trim();
  const region = String(formData.get('region') ?? '').trim();
  const displayName = String(formData.get('displayName') ?? '').trim();
  const supportEmail = String(formData.get('supportEmail') ?? '').trim().toLowerCase();
  const locale = String(formData.get('defaultLocale') ?? 'en');
  const timezone = String(formData.get('timezone') ?? 'UTC').trim();
  const aiEnabled = formData.get('aiEnabled') === 'on';
  const domains = String(formData.get('allowedEmailDomains') ?? '')
    .split(/[,\n]/)
    .map((value) => value.trim().toLowerCase())
    .filter(Boolean);

  const session = await requireTenantPermission(tenantSlug, 'platform.admin');
  if (!session.tenantId) redirect(`/app/${tenantSlug}/admin/settings?error=forbidden`);

  const invalid =
    name.length < 2 || name.length > 120 ||
    region.length < 2 || region.length > 64 ||
    displayName.length > 120 ||
    (supportEmail.length > 0 && !EMAIL.test(supportEmail)) ||
    !LOCALES.has(locale) ||
    timezone.length < 1 || timezone.length > 100 ||
    domains.some((domain) => !DOMAIN.test(domain));
  if (invalid) redirect(`/app/${tenantSlug}/admin/settings?error=invalid`);

  await withTenant(session.tenantId, async (db) => {
    await updateOrganizationProfile(db, { tenantId: session.tenantId!, name, region });
    await upsertOrganizationSettings(db, {
      tenantId: session.tenantId!,
      displayName: displayName || null,
      supportEmail: supportEmail || null,
      defaultLocale: locale,
      timezone,
      allowedEmailDomains: [...new Set(domains)],
      aiEnabled,
    });
    await audit(db, {
      tenantId: session.tenantId!,
      actorId: session.actorId,
      action: 'organization.settings.update',
      entityType: 'organization',
      entityId: session.tenantId!,
      payload: {
        region, defaultLocale: locale, timezone, aiEnabled,
        allowedEmailDomains: [...new Set(domains)],
      },
    });
  });

  revalidatePath(`/app/${tenantSlug}`, 'layout');
  redirect(`/app/${tenantSlug}/admin/settings?saved=1`);
}
