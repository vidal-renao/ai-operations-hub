import { notFound } from 'next/navigation';
import { hubConfig } from '@hub/core';
import { getOrganizationBySlug } from '@/lib/db';
import { toggleModuleAction } from './actions';
import { requireTenantPermission } from '@/lib/authorization';
import { getRequestLocale, getTranslations } from '@/lib/i18n';
import { navCopy } from '@/components/sidebar/nav-copy';

interface MarketplacePageProps {
  params: Promise<{ tenantSlug: string }>;
}

export default async function MarketplacePage({ params }: MarketplacePageProps) {
  const { tenantSlug } = await params;
  await requireTenantPermission(tenantSlug, 'platform.marketplace.manage');
  const [tenant, t, locale] = await Promise.all([
    getOrganizationBySlug(tenantSlug),
    getTranslations('marketplace'),
    getRequestLocale(),
  ]);
  if (!tenant) notFound();

  const { modules } = hubConfig.moduleRegistry;
  const activeSet = new Set(tenant.activeModules);

  return (
    <div className="p-8 max-w-4xl">
      <h1 className="text-h2 font-bold text-ink">{t('title')}</h1>
      <p className="text-hub-slate-600 mt-1 mb-8">
        {t('subtitle_before')} <strong>{tenant.name}</strong>. {t('subtitle_after')}
      </p>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {modules.map(module => {
          const isActive = activeSet.has(module.id);
          return (
            <form key={module.id} action={toggleModuleAction}>
              <input type="hidden" name="tenantSlug" value={tenantSlug} />
              <input type="hidden" name="moduleId"   value={module.id} />
              <input type="hidden" name="activate"   value={isActive ? '0' : '1'} />

              <button
                type="submit"
                className={[
                  'w-full text-left p-4 rounded-lg border-2 transition-all cursor-pointer',
                  isActive
                    ? 'border-primary bg-primary-bg'
                    : 'border-hub-slate-200 bg-white hover:border-primary hover:bg-primary-bg/30',
                ].join(' ')}
              >
                <div className="flex items-start justify-between gap-2 mb-1">
                  <span className="font-semibold text-ink text-body leading-tight">{navCopy(locale, module.name)}</span>
                  <span
                    className={[
                      'shrink-0 text-small px-2 py-0.5 rounded-pill font-medium',
                      isActive
                        ? 'text-primary bg-white/60'
                        : 'text-hub-slate-600 bg-hub-slate-100',
                    ].join(' ')}
                  >
                    {isActive ? t('active') : (t(`tier.${module.tier}`) || module.tier)}
                  </span>
                </div>
                <p className="text-small text-hub-slate-600">
                  {isActive ? t('deactivate') : t('activate')}
                </p>
              </button>
            </form>
          );
        })}
      </div>
    </div>
  );
}
