import { notFound } from 'next/navigation';
import { hubConfig, hasPermission } from '@hub/core';
import { getOrganizationBySlug } from '@/lib/db';
import { getSession } from '@/lib/auth';
import { getPlatformText } from '@/lib/platform';
import { NoAccess } from '@/components/page';
import { toggleModuleAction } from './actions';

interface MarketplacePageProps {
  params: Promise<{ tenantSlug: string }>;
  searchParams: Promise<{ error?: string }>;
}

export const dynamic = 'force-dynamic';

const ERROR_TEXT: Record<string, string> = {
  missing_dependencies: 'Cannot activate: required modules are not active',
  required_by_active_module: 'Cannot deactivate: other active modules depend on it',
  unknown_module: 'Unknown module',
  not_found: 'Organisation not found',
};

function describeError(code: string): string {
  const [reason = '', modules = ''] = code.split(':');
  const base = ERROR_TEXT[reason] ?? 'The change was rejected';
  return modules ? `${base} (${modules.split(',').join(', ')}).` : `${base}.`;
}

export default async function MarketplacePage({ params, searchParams }: MarketplacePageProps) {
  const { tenantSlug } = await params;
  const { error } = await searchParams;
  const session = await getSession({ tenantSlug });
  if (!session.authenticated || !session.member) notFound();
  if (!hasPermission(session.permissions, 'platform.marketplace.manage')) {
    const { t } = await getPlatformText();
    return <NoAccess title={t('common.no_access')} body={t('settings.forbidden')} />;
  }
  const tenant = await getOrganizationBySlug(tenantSlug);
  if (!tenant) notFound();

  const { modules } = hubConfig.moduleRegistry;
  const activeSet = new Set(tenant.activeModules);

  const TIER_LABEL: Record<string, string> = {
    starter:  'Starter',
    growth:   'Growth',
    industry: 'Industry',
    ai:       'AI',
  };

  return (
    <div className="p-8 max-w-4xl">
      <h1 className="text-h2 font-bold text-ink">Marketplace</h1>
      <p className="text-hub-slate-600 mt-1 mb-8">
        Activate or deactivate modules for <strong>{tenant.name}</strong>.
        Changes take effect immediately — no redeploy needed.
      </p>

      {error ? (
        <p role="alert" className="mb-4 rounded-lg border border-hub-slate-200 bg-white p-3 text-body text-ink">
          {describeError(error)}
        </p>
      ) : null}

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
                  <span className="font-semibold text-ink text-body leading-tight">{module.name}</span>
                  <span
                    className={[
                      'shrink-0 text-small px-2 py-0.5 rounded-pill font-medium',
                      isActive
                        ? 'text-primary bg-white/60'
                        : 'text-hub-slate-600 bg-hub-slate-100',
                    ].join(' ')}
                  >
                    {isActive ? 'Active' : (TIER_LABEL[module.tier] ?? module.tier)}
                  </span>
                </div>
                <p className="text-small text-hub-slate-600">
                  {isActive ? 'Click to deactivate' : 'Click to activate'}
                </p>
              </button>
            </form>
          );
        })}
      </div>
    </div>
  );
}
