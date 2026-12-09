import Link from 'next/link';
import { getTranslations } from '@/lib/i18n';
import { MspAssetForm } from '@/components/crm/msp/service-forms';
import { MspError } from '@/components/crm/msp/error';
import { crmPageQuery } from '../../../data';
import { getMspServiceCaller } from '../../service-data';
import { saveMspAssetAction } from '../../service-actions';

interface Props {
  params: Promise<{ tenantSlug: string }>;
  searchParams: Promise<{ error?: string }>;
}

export default async function NewMspAssetPage({ params, searchParams }: Props) {
  const { session, caller, crm } = await getMspServiceCaller((await params).tenantSlug, true);
  const [accounts, t] = await Promise.all([
    crmPageQuery(() => crm.accounts.options({ tenantSlug: session.tenantSlug })),
    getTranslations('crm'),
  ]);
  await crmPageQuery(() => caller.assets.options({ tenantSlug: session.tenantSlug }));
  return <div className="p-6 max-w-3xl">
    <Link href={`/app/${session.tenantSlug}/crm/msp/assets`} className="text-primary text-small">{t('back')}</Link>
    <h1 className="text-h2 font-bold text-ink my-6">{t('msp.assets.new')}</h1>
    <MspError error={(await searchParams).error} t={t} />
    <MspAssetForm tenantSlug={session.tenantSlug} accounts={accounts} action={saveMspAssetAction} t={t} />
  </div>;
}
