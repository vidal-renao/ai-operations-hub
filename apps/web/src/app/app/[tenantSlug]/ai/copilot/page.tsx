import { requireTenantAccess } from '@/app/app/[tenantSlug]/authorize';
import { notFound } from 'next/navigation';
import { getOrganizationBySlug } from '@hub/db';
import { getTranslations } from '@/lib/i18n';
import { CopilotPanel } from '@/components/copilot/copilot-panel';

interface Props {
  params: Promise<{ tenantSlug: string }>;
}

export default async function CopilotPage({ params }: Props) {
  const { tenantSlug } = await params;
  await requireTenantAccess(tenantSlug, 'ai.copilot.use');
  const [t, org] = await Promise.all([
    getTranslations('copilot'),
    getOrganizationBySlug(tenantSlug),
  ]);
  if (!org) notFound();

  return (
    <div className="flex flex-col h-[calc(100vh-0px)] max-h-screen">
      {/* Header */}
      <div className="shrink-0 px-6 py-4 border-b border-hub-slate-200 flex items-center gap-3">
        <span className="text-primary text-xl" aria-hidden>✦</span>
        <div>
          <h1 className="text-subhead font-semibold text-ink">{t('title')}</h1>
          <p className="text-small text-hub-slate-400">{t('subtitle').replace('{tenant}', org.name)}</p>
        </div>
      </div>

      {/* Panel */}
      <div className="flex-1 overflow-hidden">
        <CopilotPanel
          tenantSlug={tenantSlug}
          placeholder={t('placeholder')}
          sendLabel={t('send')}
          groundedLabel={t('grounded')}
          emptyLabel={t('empty')}
          limitLabel={t('limit_reached')}
          requestFailedLabel={t('request_failed')}
        />
      </div>
    </div>
  );
}
