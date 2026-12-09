import Link from 'next/link';
import { hasPermission } from '@hub/core';
import { DateTimeValue } from '../date-time';
import { formatMspMoney } from '@/app/app/[tenantSlug]/crm/msp/money-input';
import type { MspContract } from './contract-form';
import type { MspQuote } from './quote-form';
import { MspNavigation } from './navigation';

export function MspRecordList({
  kind,
  tenantSlug,
  records,
  page,
  hasNext,
  canManage,
  permissions,
  t,
}: {
  kind: 'contracts' | 'quotes';
  tenantSlug: string;
  records: (MspContract | MspQuote)[];
  page: number;
  hasNext: boolean;
  canManage: boolean;
  permissions: readonly string[];
  t: (key: string) => string;
}) {
  const base = `/app/${tenantSlug}/crm/msp/${kind}`;
  return (
    <>
      <header className="flex items-center justify-between gap-4 flex-wrap mb-6">
        <h1 className="text-h2 font-bold text-ink">{t(`msp.${kind}.title`)}</h1>
        {canManage && (
          <Link
            href={`${base}/new`}
            className="rounded-md bg-primary px-4 py-2 font-semibold text-white"
          >
            {t(`msp.${kind}.new`)}
          </Link>
        )}
      </header>
      <MspNavigation tenantSlug={tenantSlug} current={kind} t={t} canManage={canManage}
        showService={hasPermission(permissions, 'itsm.asset.manage')} />
      {records.length === 0 ? (
        <p className="text-body text-hub-slate-600 py-12">{t('empty')}</p>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-hub-slate-200">
          <table className="w-full text-left text-body">
            <thead className="bg-hub-slate-100 text-small">
              <tr>
                <th scope="col" className="px-4 py-3">
                  {t('fields.title')}
                </th>
                <th scope="col" className="px-4 py-3">
                  {t(kind === 'quotes' ? 'fields.status' : 'msp.contracts.renews_at')}
                </th>
                <th scope="col" className="px-4 py-3">
                  {t(kind === 'quotes' ? 'msp.pricing.total' : 'msp.contracts.sla_mode')}
                </th>
              </tr>
            </thead>
            <tbody>
              {records.map((record) => (
                <tr key={record.id} className="border-t border-hub-slate-200">
                  <td className="px-4 py-3">
                    <Link
                      href={`${base}/${record.id}`}
                      className="text-primary font-medium hover:underline"
                    >
                      {record.title}
                    </Link>
                  </td>
                  {'currency' in record ? (
                    <>
                      <td className="px-4 py-3">{t(`msp.status.${record.status}`)}</td>
                      <td className="px-4 py-3">
                        {formatMspMoney(record.totalMinor, record.currency)}
                      </td>
                    </>
                  ) : (
                    <>
                      <td className="px-4 py-3">
                        {record.renewsAt ? <DateTimeValue value={record.renewsAt} /> : '—'}
                      </td>
                      <td className="px-4 py-3">{t(`msp.sla.${record.slaMode}`)}</td>
                    </>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {(page > 0 || hasNext) && (
        <nav aria-label={t('pagination')} className="flex justify-between mt-5 text-small">
          {page > 0 ? (
            <Link href={`${base}${page > 1 ? `?page=${page - 1}` : ''}`} className="text-primary">
              {t('previous')}
            </Link>
          ) : (
            <span />
          )}
          {hasNext && (
            <Link href={`${base}?page=${page + 1}`} className="text-primary">
              {t('next')}
            </Link>
          )}
        </nav>
      )}
    </>
  );
}
