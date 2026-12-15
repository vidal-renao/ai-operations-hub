import Link from 'next/link';
import { notFound } from 'next/navigation';
import { TRPCError } from '@trpc/server';
import { hasPermission } from '@hub/core';
import { getTranslations } from '@/lib/i18n';
import { DateTimeValue } from '@/components/crm/date-time';
import { MspMaintenanceForm } from '@/components/crm/msp/service-forms';
import { MspError } from '@/components/crm/msp/error';
import { crmPageQuery } from '../../../data';
import { getMspServiceCaller } from '../../service-data';
import { saveMspMaintenanceAction } from '../../service-actions';

interface Props {
  params: Promise<{ tenantSlug: string; id: string }>;
  searchParams: Promise<{ error?: string }>;
}

export default async function MspMaintenanceDetailPage({ params, searchParams }: Props) {
  const { tenantSlug, id } = await params;
  const { session, caller } = await getMspServiceCaller(tenantSlug);
  let item;
  try { item = await caller.maintenance.get({ tenantSlug: session.tenantSlug, id }); }
  catch (error) {
    if (error instanceof TRPCError && (error.code === 'NOT_FOUND' || error.code === 'BAD_REQUEST')) notFound();
    throw error;
  }
  const assets = await crmPageQuery(() => caller.assets.options({ tenantSlug: session.tenantSlug }));
  const canManage = hasPermission(session.permissions, 'crm.record.manage');
  const t = await getTranslations('crm');
  return <div className="p-6 max-w-3xl">
    <Link href={`/app/${session.tenantSlug}/crm/msp/maintenance`} className="text-primary text-small">{t('back')}</Link>
    <h1 className="text-h2 font-bold text-ink my-6">{item.title}</h1>
    <MspError error={(await searchParams).error} t={t} />
    {canManage ? <MspMaintenanceForm tenantSlug={session.tenantSlug} record={item} assets={assets} action={saveMspMaintenanceAction} t={t} />
      : <dl className="space-y-3 text-body"><div><dt>{t('msp.maintenance.asset')}</dt><dd>{assets.find((asset) => asset.id === item.assetId)?.name ?? '—'}</dd></div><div><dt>{t('msp.maintenance.scheduled_at')}</dt><dd><DateTimeValue value={item.scheduledAt} /></dd></div><div><dt>{t('fields.notes')}</dt><dd>{item.notes ?? '—'}</dd></div></dl>}
  </div>;
}
