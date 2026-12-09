import { notFound } from 'next/navigation';
import { hasPermission } from '@hub/core';
import { getOrganizationBySlug } from '@hub/db';
import { getSession } from '@/lib/auth';
import { getPlatformText } from '@/lib/platform';
import { labelFor } from '@/lib/platform-text';
import { NoAccess, PageHeader } from '@/components/page';

interface Props {
  params: Promise<{ tenantSlug: string }>;
}

export const dynamic = 'force-dynamic';

/** Read-only organisation profile. Editing arrives with T-0702. Gated by platform.admin. */
export default async function SettingsPage({ params }: Props): Promise<React.ReactElement> {
  const { tenantSlug } = await params;
  const { t, messages } = await getPlatformText();
  const session = await getSession({ tenantSlug });
  if (!hasPermission(session?.permissions ?? [], 'platform.admin')) {
    return <NoAccess title={t('common.no_access')} body={t('settings.forbidden')} />;
  }
  const org = await getOrganizationBySlug(tenantSlug);
  if (!org) notFound();

  const rows: Array<[string, string]> = [
    [t('settings.name'), org.name],
    [t('settings.identifier'), org.slug],
    [t('settings.industry'), labelFor(messages, 'industry', org.industry)],
    [t('settings.plan'), labelFor(messages, 'plan', org.plan)],
    [t('settings.status'), org.status.charAt(0).toUpperCase() + org.status.slice(1)],
    [t('settings.region'), org.region],
    [t('settings.modules'), org.activeModules.map((m) => labelFor(messages, 'modules', m)).join(', ') || t('common.none')],
  ];

  return (
    <div className="p-6 max-w-3xl">
      <PageHeader title={t('settings.title')} subtitle={`${t('settings.subtitle')} ${t('common.read_only')}`} />
      <dl className="rounded-lg border border-hub-slate-200 bg-white shadow-card divide-y divide-hub-slate-200">
        {rows.map(([k, v]) => (
          <div key={k} className="grid grid-cols-3 gap-4 px-5 py-3">
            <dt className="text-small text-hub-slate-600 uppercase tracking-wide">{k}</dt>
            <dd className="col-span-2 text-ink">{v}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
