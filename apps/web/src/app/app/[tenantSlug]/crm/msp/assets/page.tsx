import Link from 'next/link';
import { hasPermission } from '@hub/core';
import { getTranslations } from '@/lib/i18n';
import { MspNavigation } from '@/components/crm/msp/navigation';
import { CRM_PAGE_SIZE } from '@/components/crm/record-list';
import { crmPageQuery, parseCrmPage } from '../../data';
import { getMspServiceCaller } from '../service-data';

interface Props {
  params: Promise<{ tenantSlug: string }>;
  searchParams: Promise<{ page?: string | string[] }>;
}

export default async function MspAssetsPage({ params, searchParams }: Props) {
  const { session, caller, crm } = await getMspServiceCaller((await params).tenantSlug);
  const page = parseCrmPage((await searchParams).page);
  const [rows, accounts, t] = await Promise.all([
    crmPageQuery(() => caller.assets.list({ tenantSlug: session.tenantSlug, limit: CRM_PAGE_SIZE + 1, offset: page * CRM_PAGE_SIZE })),
    crmPageQuery(() => crm.accounts.options({ tenantSlug: session.tenantSlug })),
    getTranslations('crm'),
  ]);
  const accountNames = new Map(accounts.map((account) => [account.id, account.name]));
  const canManage = hasPermission(session.permissions, 'crm.record.manage');
  const base = `/app/${session.tenantSlug}/crm/msp/assets`;
  return (
    <div className="p-6 max-w-5xl">
      <header className="flex items-center justify-between gap-4 mb-6">
        <h1 className="text-h2 font-bold text-ink">{t('msp.assets.title')}</h1>
        {canManage && <Link href={`${base}/new`} className="rounded-md bg-primary px-4 py-2 font-semibold text-white">{t('msp.assets.new')}</Link>}
      </header>
      <MspNavigation tenantSlug={session.tenantSlug} current="assets" t={t} canManage={canManage} showService />
      {rows.length === 0 ? <p className="text-hub-slate-600">{t('empty')}</p> : (
        <ul className="space-y-3">
          {rows.slice(0, CRM_PAGE_SIZE).map((asset) => <li key={asset.id} className="rounded-lg border border-hub-slate-200 bg-white p-4">
            <Link href={`${base}/${asset.id}`} className="font-semibold text-primary hover:underline">{asset.name}</Link>
            <div className="text-small text-hub-slate-600">{accountNames.get(asset.accountId ?? '') ?? t('no_account')} · {asset.type}</div>
          </li>)}
        </ul>
      )}
      {(page > 0 || rows.length > CRM_PAGE_SIZE) && <nav aria-label={t('pagination')} className="mt-5 flex justify-between text-primary text-small">
        {page > 0 ? <Link href={`${base}?page=${page - 1}`}>{t('previous')}</Link> : <span />}
        {rows.length > CRM_PAGE_SIZE && <Link href={`${base}?page=${page + 1}`}>{t('next')}</Link>}
      </nav>}
    </div>
  );
}
