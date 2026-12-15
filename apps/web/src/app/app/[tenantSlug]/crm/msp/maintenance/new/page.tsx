import Link from 'next/link';
import { getTranslations } from '@/lib/i18n';
import { MspMaintenanceForm } from '@/components/crm/msp/service-forms';
import { MspError } from '@/components/crm/msp/error';
import { crmPageQuery } from '../../../data';
import { getMspServiceCaller } from '../../service-data';
import { saveMspMaintenanceAction } from '../../service-actions';

interface Props {
  params: Promise<{ tenantSlug: string }>;
  searchParams: Promise<{ error?: string }>;
}

export default async function NewMspMaintenancePage({ params, searchParams }: Props) {
  const { session, caller } = await getMspServiceCaller((await params).tenantSlug, true);
  const [assets, t] = await Promise.all([
    crmPageQuery(() => caller.assets.options({ tenantSlug: session.tenantSlug })),
    getTranslations('crm'),
  ]);
  return <div className="p-6 max-w-3xl">
    <Link href={`/app/${session.tenantSlug}/crm/msp/maintenance`} className="text-primary text-small">{t('back')}</Link>
    <h1 className="text-h2 font-bold text-ink my-6">{t('msp.maintenance.new')}</h1>
    <MspError error={(await searchParams).error} t={t} />
    <MspMaintenanceForm tenantSlug={session.tenantSlug} assets={assets} action={saveMspMaintenanceAction} t={t} />
  </div>;
}
