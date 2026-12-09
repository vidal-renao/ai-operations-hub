import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getMessages } from '@/lib/i18n';
import { msg } from '@/lib/i18n-client';
import { TrpcProvider } from '@/lib/trpc/provider';
import { fill, formatDate, formatMoney, sumOpenDealsByCurrency } from '@/lib/crm/format';
import { isUuid } from '@/lib/crm/list-params';
import { BULK_PAGE_SIZE, fetchAll, getCrmAccess, orNotFound } from '@/lib/crm/server';
import { AccountForm } from '@/components/crm/account-form';
import { CrmActivity } from '@/components/crm/activity';
import { CrmDocumentLinks } from '@/components/crm/document-links';
import { getCrmActivity } from '../../activity-data';
import { getCrmDocuments } from '../../document-data';
import { BackLink, DetailList, ForbiddenNotice, LINK, StageBadge, TH, TruncatedNote } from '@/components/crm/ui';

interface Props {
  params: Promise<{ tenantSlug: string; accountId: string }>;
  searchParams: Promise<{
    activityPage?: string | string[]; documentsPage?: string | string[];
    documentPage?: string | string[]; documentQuery?: string | string[];
    documentError?: string | string[];
  }>;
}

export const dynamic = 'force-dynamic';

export default async function AccountDetailPage({ params, searchParams }: Props): Promise<React.ReactElement> {
  const { tenantSlug, accountId } = await params;
  const [messages, access] = await Promise.all([getMessages('crm'), getCrmAccess(tenantSlug)]);
  if (!access.canView) return <ForbiddenNotice messages={messages} />;
  if (!isUuid(accountId)) notFound();

  const t = (k: string): string => msg(messages, k);
  const { caller, locale } = access;
  const account = await orNotFound(caller.getAccount({ tenantSlug, id: accountId }));
  const [contacts, deals] = await Promise.all([
    fetchAll((page) => caller.listContacts({ tenantSlug, accountId, page, pageSize: BULK_PAGE_SIZE })),
    fetchAll((page) => caller.listDeals({ tenantSlug, accountId, page, pageSize: BULK_PAGE_SIZE })),
  ]);
  const openTotals = sumOpenDealsByCurrency(deals.items);
  const base = `/app/${tenantSlug}/crm`;
  const search = await searchParams;
  const activity = await getCrmActivity(access.session, 'crm_account', accountId, search.activityPage);
  const documents = await getCrmDocuments(access.session, 'account', accountId, search);
  const basePath = `${base}/accounts/${accountId}`;

  return (
    <div className="p-6 max-w-4xl">
      <BackLink href={`${base}/accounts`} label={t('accounts.back')} />
      <h1 className="text-h2 font-bold text-ink mb-6">{account.name}</h1>

      <DetailList items={[
        { label: t('accounts.fields.industry'), value: account.industry ?? t('common.none') },
        { label: t('accounts.fields.website'), value: account.website && /^https?:\/\//i.test(account.website)
            ? <a href={account.website} target="_blank" rel="noopener noreferrer" className={`${LINK} break-all`}>{account.website}</a>
            : (account.website ?? t('common.none')) },
        { label: t('accounts.fields.phone'), value: account.phone ?? t('common.none') },
        { label: t('accounts.fields.created'), value: account.createdAt.toLocaleDateString(locale) },
        { label: t('accounts.fields.notes'), value: account.notes ?? t('common.none') },
        { label: t('accounts.detail.open_total'), value: openTotals.length === 0 && !deals.truncated
            ? t('accounts.detail.open_total_none')
            : <>
                {deals.truncated && <span className="block text-small text-hub-slate-600">{fill(t('accounts.detail.open_total_partial'), { count: deals.items.length })}</span>}
                <ul>{openTotals.map((s) => <li key={s.currency}>{formatMoney(s.amount, s.currency, locale)}</li>)}</ul>
              </> },
      ]} />
      {deals.truncated && <TruncatedNote messages={messages} count={deals.items.length} id="acc-deals-note" totals />}

      <section aria-labelledby="acc-contacts" className="mt-10">
        <h2 id="acc-contacts" className="text-subhead font-semibold text-ink mb-3">{t('accounts.detail.contacts')} ({contacts.items.length})</h2>
        {contacts.items.length === 0 ? (
          <p className="text-hub-slate-600">{t('accounts.detail.contacts_empty')}</p>
        ) : (
          <div className="rounded-lg border border-hub-slate-200 overflow-x-auto shadow-card">
            <table className="w-full text-body" aria-describedby={contacts.truncated ? 'acc-contacts-note' : undefined}>
              <caption className="sr-only">{t('accounts.detail.contacts')}</caption>
              <thead className="bg-hub-slate-100 text-hub-slate-600 text-small uppercase tracking-wide">
                <tr>
                  <th className={TH} scope="col">{t('contacts.fields.name')}</th>
                  <th className={TH} scope="col">{t('contacts.fields.email')}</th>
                  <th className={TH} scope="col">{t('contacts.fields.job_title')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hub-slate-200">
                {contacts.items.map((c) => (
                  <tr key={c.id}>
                    <th scope="row" className="px-4 py-3 text-left font-normal">
                      <Link href={`${base}/contacts/${c.id}`} className={LINK}>{c.firstName} {c.lastName}</Link>
                    </th>
                    <td className="px-4 py-3 text-hub-slate-600 break-all">{c.email ?? t('common.none')}</td>
                    <td className="px-4 py-3 text-hub-slate-600">{c.jobTitle ?? t('common.none')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {contacts.truncated && <TruncatedNote messages={messages} count={contacts.items.length} id="acc-contacts-note" />}
      </section>

      <section aria-labelledby="acc-deals" className="mt-10">
        <h2 id="acc-deals" className="text-subhead font-semibold text-ink mb-3">{t('accounts.detail.deals')} ({deals.items.length})</h2>
        {deals.items.length === 0 ? (
          <p className="text-hub-slate-600">{t('accounts.detail.deals_empty')}</p>
        ) : (
          <div className="rounded-lg border border-hub-slate-200 overflow-x-auto shadow-card">
            <table className="w-full text-body" aria-describedby={deals.truncated ? 'acc-deals-note' : undefined}>
              <caption className="sr-only">{t('accounts.detail.deals')}</caption>
              <thead className="bg-hub-slate-100 text-hub-slate-600 text-small uppercase tracking-wide">
                <tr>
                  <th className={TH} scope="col">{t('deals.fields.title')}</th>
                  <th className={TH} scope="col">{t('deals.fields.stage')}</th>
                  <th className={TH} scope="col">{t('deals.fields.amount')}</th>
                  <th className={TH} scope="col">{t('deals.fields.expected_close')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hub-slate-200">
                {deals.items.map((d) => (
                  <tr key={d.id}>
                    <th scope="row" className="px-4 py-3 text-left font-normal">
                      <Link href={`${base}/deals/${d.id}`} className={LINK}>{d.title}</Link>
                    </th>
                    <td className="px-4 py-3"><StageBadge stage={d.stage} messages={messages} /></td>
                    <td className="px-4 py-3">{formatMoney(d.amount, d.currency, locale)}</td>
                    <td className="px-4 py-3 text-hub-slate-600">{d.expectedCloseDate ? formatDate(d.expectedCloseDate, locale) : t('common.none')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {access.canManage && (
        <section aria-labelledby="acc-edit" className="mt-10 max-w-2xl">
          <h2 id="acc-edit" className="text-subhead font-semibold text-ink mb-4">{t('accounts.detail.edit')}</h2>
          <TrpcProvider>
            <AccountForm tenantSlug={tenantSlug} messages={messages} account={{
              id: account.id, name: account.name, industry: account.industry ?? '', website: account.website ?? '',
              phone: account.phone ?? '', notes: account.notes ?? '',
            }} />
          </TrpcProvider>
        </section>
      )}
      <CrmActivity {...activity} basePath={basePath} t={t} />
      {documents && <CrmDocumentLinks {...documents} basePath={basePath} t={t} />}
    </div>
  );
}
