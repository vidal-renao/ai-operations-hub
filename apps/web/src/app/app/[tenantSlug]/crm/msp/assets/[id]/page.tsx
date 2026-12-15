import Link from 'next/link';
import { notFound } from 'next/navigation';
import { TRPCError } from '@trpc/server';
import { hasPermission } from '@hub/core';
import { getTranslations } from '@/lib/i18n';
import { MspAssetForm } from '@/components/crm/msp/service-forms';
import { MspError } from '@/components/crm/msp/error';
import { crmPageQuery } from '../../../data';
import { getMspServiceCaller } from '../../service-data';
import { saveMspAssetAction } from '../../service-actions';

interface Props {
  params: Promise<{ tenantSlug: string; id: string }>;
  searchParams: Promise<{ error?: string }>;
}

export default async function MspAssetDetailPage({ params, searchParams }: Props) {
  const { tenantSlug, id } = await params;
  const { session, caller, crm } = await getMspServiceCaller(tenantSlug);
  let asset;
  try { asset = await caller.assets.get({ tenantSlug: session.tenantSlug, id }); }
  catch (error) {
    if (error instanceof TRPCError && (error.code === 'NOT_FOUND' || error.code === 'BAD_REQUEST')) notFound();
    throw error;
  }
  const canManage = hasPermission(session.permissions, 'crm.record.manage');
  const accounts = await crmPageQuery(() => crm.accounts.options({ tenantSlug: session.tenantSlug }));
  const t = await getTranslations('crm');
  return <div className="p-6 max-w-3xl">
    <Link href={`/app/${session.tenantSlug}/crm/msp/assets`} className="text-primary text-small">{t('back')}</Link>
    <h1 className="text-h2 font-bold text-ink my-6">{asset.name}</h1>
    <MspError error={(await searchParams).error} t={t} />
    {canManage ? <MspAssetForm tenantSlug={session.tenantSlug} record={asset} accounts={accounts} action={saveMspAssetAction} t={t} />
      : <dl className="space-y-3 text-body"><div><dt>{t('fields.account')}</dt><dd>{accounts.find((item) => item.id === asset.accountId)?.name ?? t('no_account')}</dd></div><div><dt>{t('msp.assets.type')}</dt><dd>{asset.type}</dd></div><div><dt>{t('msp.assets.serial')}</dt><dd>{asset.serialNumber ?? '—'}</dd></div></dl>}
  </div>;
}
