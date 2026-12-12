import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getMessages } from '@/lib/i18n';
import { msg } from '@/lib/i18n-client';
import { parseListParams, listHref, outOfRangeRedirectPage } from '@/lib/crm/list-params';
import type { RawSearchParams } from '@/lib/crm/list-params';
import { getCrmAccess } from '@/lib/crm/server';
import { BUTTON_PRIMARY, ForbiddenNotice, LINK, Pagination, TH } from '@/components/crm/ui';

interface Props {
  params: Promise<{ tenantSlug: string }>;
  searchParams: Promise<RawSearchParams>;
}

export const dynamic = 'force-dynamic';

export default async function AccountListPage({ params, searchParams }: Props): Promise<React.ReactElement> {
  const { tenantSlug } = await params;
  const [messages, access, raw] = await Promise.all([getMessages('crm'), getCrmAccess(tenantSlug), searchParams]);
  if (!access.canView) return <ForbiddenNotice messages={messages} />;

  const t = (k: string): string => msg(messages, k);
  const query = parseListParams(raw);
  const base = `/app/${tenantSlug}/crm/accounts`;
  const res = await access.caller.listAccounts({ tenantSlug, page: query.page });
  const lastPage = outOfRangeRedirectPage({ page: query.page, pageSize: res.pageSize, total: res.total, itemCount: res.items.length });
  if (lastPage !== null) redirect(listHref(base, query, { page: lastPage }));

  return (
    <div className="p-6 max-w-5xl">
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-h2 font-bold text-ink">{t('accounts.title')}</h1>
        {access.canManage && <Link href={`${base}/new`} className={BUTTON_PRIMARY}>{t('accounts.new')}</Link>}
      </div>

      {res.total === 0 ? (
        <p className="text-hub-slate-600 py-16 text-center">{t('accounts.empty')}</p>
      ) : (
        <>
          <div className="rounded-lg border border-hub-slate-200 overflow-x-auto shadow-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary" tabIndex={0}>
            <table className="w-full text-body">
              <caption className="sr-only">{t('accounts.title')} — {t('common.table_caption_hint')}</caption>
              <thead className="bg-hub-slate-100 text-hub-slate-600 text-small uppercase tracking-wide">
                <tr>
                  <th className={TH} scope="col">{t('accounts.fields.name')}</th>
                  <th className={TH} scope="col">{t('accounts.fields.industry')}</th>
                  <th className={TH} scope="col">{t('accounts.fields.website')}</th>
                  <th className={TH} scope="col">{t('accounts.fields.phone')}</th>
                  <th className={TH} scope="col">{t('accounts.fields.created')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hub-slate-200">
                {res.items.map((a) => (
                  <tr key={a.id} className="hover:bg-hub-slate-100/50 transition-colors">
                    <th scope="row" className="px-4 py-3 text-left font-normal">
                      <Link href={`${base}/${a.id}`} className={LINK}>{a.name}</Link>
                    </th>
                    <td className="px-4 py-3 text-hub-slate-600">{a.industry ?? t('common.none')}</td>
                    <td className="px-4 py-3 text-hub-slate-600 break-all">{a.website ?? t('common.none')}</td>
                    <td className="px-4 py-3 text-hub-slate-600">{a.phone ?? t('common.none')}</td>
                    <td className="px-4 py-3 text-hub-slate-400 text-small">{a.createdAt.toLocaleDateString(access.locale)}</td>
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
