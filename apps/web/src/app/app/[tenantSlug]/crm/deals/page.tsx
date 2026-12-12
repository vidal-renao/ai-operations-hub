import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getMessages } from '@/lib/i18n';
import { msg } from '@/lib/i18n-client';
import { formatDate, formatMoney } from '@/lib/crm/format';
import { parseListParams, listHref, outOfRangeRedirectPage } from '@/lib/crm/list-params';
import type { RawSearchParams } from '@/lib/crm/list-params';
import { DEAL_STAGES } from '@/lib/crm/schemas';
import { getCrmAccess, loadAccountOptions } from '@/lib/crm/server';
import { BUTTON_PRIMARY, BUTTON_SECONDARY, ForbiddenNotice, INPUT, LINK, Pagination, StageBadge, TH, TruncatedNote } from '@/components/crm/ui';

interface Props {
  params: Promise<{ tenantSlug: string }>;
  searchParams: Promise<RawSearchParams>;
}

export const dynamic = 'force-dynamic';

export default async function DealListPage({ params, searchParams }: Props): Promise<React.ReactElement> {
  const { tenantSlug } = await params;
  const [messages, access, raw] = await Promise.all([getMessages('crm'), getCrmAccess(tenantSlug), searchParams]);
  if (!access.canView) return <ForbiddenNotice messages={messages} />;

  const t = (k: string): string => msg(messages, k);
  const { locale } = access;
  const query = parseListParams(raw);
  const base = `/app/${tenantSlug}/crm/deals`;
  const [res, accounts] = await Promise.all([
    access.caller.listDeals({ tenantSlug, page: query.page, stage: query.stage, accountId: query.accountId }),
    loadAccountOptions(access.caller, tenantSlug),
  ]);
  const lastPage = outOfRangeRedirectPage({ page: query.page, pageSize: res.pageSize, total: res.total, itemCount: res.items.length });
  if (lastPage !== null) redirect(listHref(base, query, { page: lastPage }));
  const accountName = new Map(accounts.options.map((o) => [o.value, o.label]));
  const filtered = query.stage !== undefined || query.accountId !== undefined;

  return (
    <div className="p-6 max-w-6xl">
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-h2 font-bold text-ink">{t('deals.title')}</h1>
        {access.canManage && <Link href={`${base}/new`} className={BUTTON_PRIMARY}>{t('deals.new')}</Link>}
      </div>

      <form method="get" role="search" aria-label={t('common.filters')} className="flex flex-wrap items-end gap-3 mb-6">
        <div>
          <label htmlFor="f-stage" className="block text-small font-medium text-hub-slate-600 mb-1">{t('deals.filter_stage')}</label>
          <select id="f-stage" name="stage" defaultValue={query.stage ?? ''} className={INPUT}>
            <option value="">{t('deals.all_stages')}</option>
            {DEAL_STAGES.map((s) => <option key={s} value={s}>{t(`stage.${s}`)}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="f-account" className="block text-small font-medium text-hub-slate-600 mb-1">{t('deals.filter_account')}</label>
          <select id="f-account" name="accountId" defaultValue={query.accountId ?? ''} className={INPUT}
            aria-describedby={accounts.truncated ? 'f-account-note' : undefined}>
            <option value="">{t('deals.all_accounts')}</option>
            {accounts.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        </div>
        <button type="submit" className={`${BUTTON_PRIMARY} border-0 cursor-pointer`}>{t('common.apply_filters')}</button>
        {filtered && <Link href={base} className={BUTTON_SECONDARY}>{t('common.clear_filters')}</Link>}
      </form>
      {accounts.truncated && <TruncatedNote messages={messages} count={accounts.options.length} id="f-account-note" />}

      {res.total === 0 ? (
        <p className="text-hub-slate-600 py-16 text-center">{filtered ? t('deals.empty_filtered') : t('deals.empty')}</p>
      ) : (
        <>
          <div className="rounded-lg border border-hub-slate-200 overflow-x-auto shadow-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary" tabIndex={0}>
            <table className="w-full text-body">
              <caption className="sr-only">{t('deals.title')} — {t('common.table_caption_hint')}</caption>
              <thead className="bg-hub-slate-100 text-hub-slate-600 text-small uppercase tracking-wide">
                <tr>
                  <th className={TH} scope="col">{t('deals.fields.title')}</th>
                  <th className={TH} scope="col">{t('deals.fields.account')}</th>
                  <th className={TH} scope="col">{t('deals.fields.stage')}</th>
                  <th className={TH} scope="col">{t('deals.fields.amount')}</th>
                  <th className={TH} scope="col">{t('deals.fields.expected_close')}</th>
                  <th className={TH} scope="col">{t('deals.fields.created')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hub-slate-200">
                {res.items.map((d) => (
                  <tr key={d.id} className="hover:bg-hub-slate-100/50 transition-colors">
                    <th scope="row" className="px-4 py-3 text-left font-normal">
                      <Link href={`${base}/${d.id}`} className={LINK}>{d.title}</Link>
                    </th>
                    <td className="px-4 py-3">
                      {accountName.has(d.accountId)
                        ? <Link href={`/app/${tenantSlug}/crm/accounts/${d.accountId}`} className={LINK}>{accountName.get(d.accountId)}</Link>
                        : <span className="text-hub-slate-600">{t('common.none')}</span>}
                    </td>
                    <td className="px-4 py-3"><StageBadge stage={d.stage} messages={messages} /></td>
                    <td className="px-4 py-3 whitespace-nowrap">{formatMoney(d.amount, d.currency, locale)}</td>
                    <td className="px-4 py-3 text-hub-slate-600">{d.expectedCloseDate ? formatDate(d.expectedCloseDate, locale) : t('common.none')}</td>
                    <td className="px-4 py-3 text-hub-slate-600 text-small">{d.createdAt.toLocaleDateString(locale)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination messages={messages} page={res.page} pageSize={res.pageSize} total={res.total}
            hrefFor={(p) => listHref(base, query, { page: p })} />
        </>
      )}
    </div>
  );
}
