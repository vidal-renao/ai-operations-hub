import { requireTenantAccess } from '@/app/app/[tenantSlug]/authorize';
import { notFound } from 'next/navigation';
import { hubConfig } from '@hub/core';
import { getOrganizationBySlug } from '@/lib/db';
import { toggleModuleAction } from './actions';

interface MarketplacePageProps {
  params: Promise<{ tenantSlug: string }>;
}

export default async function MarketplacePage({ params }: MarketplacePageProps) {
  const { tenantSlug } = await params;
  await requireTenantAccess(tenantSlug, 'platform.marketplace.manage');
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

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {modules.map(module => {
          const isActive = activeSet.has(module.id);
          const missingDependencies = isActive ? [] : module.dependsOn.filter((id) => !activeSet.has(id));
          const dependents = isActive ? modules.filter((other) => activeSet.has(other.id) && other.dependsOn.includes(module.id)).map((other) => other.name) : [];
          const blocked = missingDependencies.length > 0 || dependents.length > 0;
          return (
            <form key={module.id} action={toggleModuleAction}>
              <input type="hidden" name="tenantSlug" value={tenantSlug} />
              <input type="hidden" name="moduleId"   value={module.id} />
              <input type="hidden" name="activate"   value={isActive ? '0' : '1'} />

              <button
                type="submit"
                disabled={blocked}
                className={[
                  'w-full text-left p-4 rounded-lg border-2 transition-all',
                  blocked ? 'cursor-not-allowed opacity-60' : 'cursor-pointer',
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
                  {missingDependencies.length > 0 ? `Requires: ${missingDependencies.join(', ')}`
                    : dependents.length > 0 ? `Required by: ${dependents.join(', ')}`
                      : isActive ? 'Click to deactivate' : 'Click to activate'}
                </p>
              </button>
            </form>
          );
        })}
      </div>
    </div>
  );
}
