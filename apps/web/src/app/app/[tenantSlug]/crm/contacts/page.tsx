import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getMessages } from '@/lib/i18n';
import { msg } from '@/lib/i18n-client';
import { parseListParams, listHref, outOfRangeRedirectPage } from '@/lib/crm/list-params';
import type { RawSearchParams } from '@/lib/crm/list-params';
import { getCrmAccess, loadAccountOptions } from '@/lib/crm/server';
import { BUTTON_PRIMARY, BUTTON_SECONDARY, ForbiddenNotice, INPUT, LINK, Pagination, TH, TruncatedNote } from '@/components/crm/ui';

interface Props {
  params: Promise<{ tenantSlug: string }>;
  searchParams: Promise<RawSearchParams>;
}

export const dynamic = 'force-dynamic';

export default async function ContactListPage({ params, searchParams }: Props): Promise<React.ReactElement> {
  const { tenantSlug } = await params;
  const [messages, access, raw] = await Promise.all([getMessages('crm'), getCrmAccess(tenantSlug), searchParams]);
  if (!access.canView) return <ForbiddenNotice messages={messages} />;

  const t = (k: string): string => msg(messages, k);
  const query = parseListParams(raw);
  const base = `/app/${tenantSlug}/crm/contacts`;
  const [res, accounts] = await Promise.all([
    access.caller.listContacts({ tenantSlug, page: query.page, accountId: query.accountId, search: query.search }),
    loadAccountOptions(access.caller, tenantSlug),
  ]);
  const lastPage = outOfRangeRedirectPage({ page: query.page, pageSize: res.pageSize, total: res.total, itemCount: res.items.length });
  if (lastPage !== null) redirect(listHref(base, query, { page: lastPage }));
  const accountName = new Map(accounts.options.map((o) => [o.value, o.label]));
  const filtered = query.accountId !== undefined || query.search !== undefined;

  return (
    <div className="p-6 max-w-5xl">
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-h2 font-bold text-ink">{t('contacts.title')}</h1>
        {access.canManage && <Link href={`${base}/new`} className={BUTTON_PRIMARY}>{t('contacts.new')}</Link>}
      </div>

      {/* Server-side filters: a plain GET form, no client JS required. */}
      <form method="get" role="search" aria-label={t('common.filters')} className="flex flex-wrap items-end gap-3 mb-6">
        <div>
          <label htmlFor="f-search" className="block text-small font-medium text-hub-slate-600 mb-1">{t('contacts.search_label')}</label>
          <input id="f-search" name="search" type="search" maxLength={100} defaultValue={query.search ?? ''}
            placeholder={t('contacts.search_placeholder')} className={INPUT} />
        </div>
        <div>
          <label htmlFor="f-account" className="block text-small font-medium text-hub-slate-600 mb-1">{t('contacts.filter_account')}</label>
          <select id="f-account" name="accountId" defaultValue={query.accountId ?? ''} className={INPUT}
            aria-describedby={accounts.truncated ? 'f-account-note' : undefined}>
            <option value="">{t('contacts.all_accounts')}</option>
            {accounts.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        </div>
        <button type="submit" className={`${BUTTON_PRIMARY} border-0 cursor-pointer`}>{t('common.apply_filters')}</button>
        {filtered && <Link href={base} className={BUTTON_SECONDARY}>{t('common.clear_filters')}</Link>}
      </form>
      {accounts.truncated && <TruncatedNote messages={messages} count={accounts.options.length} id="f-account-note" />}

      {res.total === 0 ? (
        <p className="text-hub-slate-600 py-16 text-center">{filtered ? t('contacts.empty_filtered') : t('contacts.empty')}</p>
      ) : (
        <>
          <div className="rounded-lg border border-hub-slate-200 overflow-x-auto shadow-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary" tabIndex={0}>
            <table className="w-full text-body">
              <caption className="sr-only">{t('contacts.title')} — {t('common.table_caption_hint')}</caption>
              <thead className="bg-hub-slate-100 text-hub-slate-600 text-small uppercase tracking-wide">
                <tr>
                  <th className={TH} scope="col">{t('contacts.fields.name')}</th>
                  <th className={TH} scope="col">{t('contacts.fields.email')}</th>
                  <th className={TH} scope="col">{t('contacts.fields.job_title')}</th>
                  <th className={TH} scope="col">{t('contacts.fields.account')}</th>
                  <th className={TH} scope="col">{t('contacts.fields.created')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hub-slate-200">
                {res.items.map((c) => (
                  <tr key={c.id} className="hover:bg-hub-slate-100/50 transition-colors">
                    <th scope="row" className="px-4 py-3 text-left font-normal">
                      <Link href={`${base}/${c.id}`} className={LINK}>{c.firstName} {c.lastName}</Link>
                    </th>
                    <td className="px-4 py-3 text-hub-slate-600 break-all">{c.email ?? t('common.none')}</td>
                    <td className="px-4 py-3 text-hub-slate-600">{c.jobTitle ?? t('common.none')}</td>
                    <td className="px-4 py-3">
                      {c.accountId && accountName.has(c.accountId)
                        ? <Link href={`/app/${tenantSlug}/crm/accounts/${c.accountId}`} className={LINK}>{accountName.get(c.accountId)}</Link>
                        : <span className="text-hub-slate-600">{t('common.none')}</span>}
                    </td>
                    <td className="px-4 py-3 text-hub-slate-400 text-small">{c.createdAt.toLocaleDateString(access.locale)}</td>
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
