import Link from 'next/link';
import { hasPermission } from '@hub/core';
import { getTranslations } from '@/lib/i18n';
import { DateTimeValue } from '@/components/crm/date-time';
import { MspNavigation } from '@/components/crm/msp/navigation';
import { CRM_PAGE_SIZE } from '@/components/crm/record-list';
import { crmPageQuery, parseCrmPage } from '../../data';
import { getMspServiceCaller } from '../service-data';

interface Props {
  params: Promise<{ tenantSlug: string }>;
  searchParams: Promise<{ page?: string | string[] }>;
}

export default async function MspMaintenancePage({ params, searchParams }: Props) {
  const { session, caller } = await getMspServiceCaller((await params).tenantSlug);
  const page = parseCrmPage((await searchParams).page);
  const [rows, assets, t] = await Promise.all([
    crmPageQuery(() => caller.maintenance.list({ tenantSlug: session.tenantSlug, limit: CRM_PAGE_SIZE + 1, offset: page * CRM_PAGE_SIZE })),
    crmPageQuery(() => caller.assets.options({ tenantSlug: session.tenantSlug })),
    getTranslations('crm'),
  ]);
  const assetNames = new Map(assets.map((asset) => [asset.id, asset.name]));
  const canManage = hasPermission(session.permissions, 'crm.record.manage');
  const base = `/app/${session.tenantSlug}/crm/msp/maintenance`;
  return <div className="p-6 max-w-5xl">
    <header className="flex items-center justify-between gap-4 mb-6">
      <h1 className="text-h2 font-bold text-ink">{t('msp.maintenance.title')}</h1>
      {canManage && <Link href={`${base}/new`} className="rounded-md bg-primary px-4 py-2 font-semibold text-white">{t('msp.maintenance.new')}</Link>}
    </header>
    <MspNavigation tenantSlug={session.tenantSlug} current="maintenance" t={t} canManage={canManage} showService />
    {rows.length === 0 ? <p className="text-hub-slate-600">{t('empty')}</p> : <ul className="space-y-3">
      {rows.slice(0, CRM_PAGE_SIZE).map((item) => <li key={item.id} className="rounded-lg border border-hub-slate-200 bg-white p-4">
        <Link href={`${base}/${item.id}`} className="font-semibold text-primary hover:underline">{item.title}</Link>
        <div className="text-small text-hub-slate-600">{assetNames.get(item.assetId) ?? '—'} · <DateTimeValue value={item.scheduledAt} /></div>
      </li>)}
    </ul>}
    {(page > 0 || rows.length > CRM_PAGE_SIZE) && <nav aria-label={t('pagination')} className="mt-5 flex justify-between text-primary text-small">
      {page > 0 ? <Link href={`${base}?page=${page - 1}`}>{t('previous')}</Link> : <span />}
      {rows.length > CRM_PAGE_SIZE && <Link href={`${base}?page=${page + 1}`}>{t('next')}</Link>}
    </nav>}
  </div>;
}
