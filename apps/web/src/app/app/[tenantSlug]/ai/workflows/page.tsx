import { requireTenantAccess } from '@/app/app/[tenantSlug]/authorize';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getOrganizationBySlug, withTenant, listWorkflows } from '@hub/db';
import { getTranslations } from '@/lib/i18n';
import { TrpcProvider } from '@/lib/trpc/provider';
import { InstallReferenceButton } from '@/components/workflows/install-reference-button';

interface Props {
  params: Promise<{ tenantSlug: string }>;
}

const STATUS_STYLES: Record<string, string> = {
  draft:    'bg-hub-slate-100 text-hub-slate-500',
  active:   'bg-green-100 text-green-700',
  archived: 'bg-amber-100 text-amber-700',
};

export default async function WorkflowsPage({ params }: Props) {
  const { tenantSlug } = await params;
  await requireTenantAccess(tenantSlug, 'ai.workflows.manage');
  const [t, org] = await Promise.all([
    getTranslations('workflows'),
    getOrganizationBySlug(tenantSlug),
  ]);
  if (!org) notFound();

  const workflows = await withTenant(org.id, (db) => listWorkflows(db, org.id));

  return (
    <div className="px-6 py-6 max-w-4xl">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-subhead font-semibold text-ink">{t('title')}</h1>
          <p className="text-small text-hub-slate-400">{t('subtitle').replace('{tenant}', org.name)}</p>
        </div>
        <TrpcProvider>
          <InstallReferenceButton tenantSlug={tenantSlug} label={t('install_reference')} />
        </TrpcProvider>
      </div>

      {workflows.length === 0 ? (
        <p className="text-small text-hub-slate-400 py-12 text-center border border-dashed border-hub-slate-200 rounded-lg">
          {t('empty')}
        </p>
      ) : (
        <ul className="space-y-2">
          {workflows.map((wf) => (
            <li key={wf.id}>
              <Link
                href={`/app/${tenantSlug}/ai/workflows/${wf.id}`}
                className="flex items-center justify-between px-4 py-3 rounded-lg border border-hub-slate-200 hover:bg-hub-slate-100 transition-colors"
              >
                <div>
                  <span className="font-medium text-ink">{wf.name}</span>
                  {wf.description && (
                    <p className="text-small text-hub-slate-400">{wf.description}</p>
                  )}
                </div>
                <div className="flex items-center gap-3">
                  <span className={`px-2 py-0.5 rounded-full text-small ${STATUS_STYLES[wf.status] ?? STATUS_STYLES['draft']}`}>
                    {t(`status.${wf.status}`)}
                  </span>
                  <span className="text-small text-primary">{t('open_builder')} →</span>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
