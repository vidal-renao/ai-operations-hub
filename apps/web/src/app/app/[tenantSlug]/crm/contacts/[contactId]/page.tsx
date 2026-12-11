import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getMessages } from '@/lib/i18n';
import { msg } from '@/lib/i18n-client';
import { TrpcProvider } from '@/lib/trpc/provider';
import { formatDate, formatMoney } from '@/lib/crm/format';
import { isUuid } from '@/lib/crm/list-params';
import { BULK_PAGE_SIZE, fetchAll, getCrmAccess, loadAccountOptions, orNotFound, orNull } from '@/lib/crm/server';
import { ContactForm } from '@/components/crm/contact-form';
import { CrmActivity } from '@/components/crm/activity';
import { CrmDocumentLinks } from '@/components/crm/document-links';
import { getCrmActivity } from '../../activity-data';
import { getCrmDocuments } from '../../document-data';
import { BackLink, DetailList, ForbiddenNotice, LINK, StageBadge, TH, TruncatedNote, truncatedHint } from '@/components/crm/ui';

interface Props {
  params: Promise<{ tenantSlug: string; contactId: string }>;
  searchParams: Promise<{
    activityPage?: string | string[]; documentsPage?: string | string[];
    documentPage?: string | string[]; documentQuery?: string | string[];
    documentError?: string | string[];
  }>;
}

export const dynamic = 'force-dynamic';

export default async function ContactDetailPage({ params, searchParams }: Props): Promise<React.ReactElement> {
  const { tenantSlug, contactId } = await params;
  const [messages, access] = await Promise.all([getMessages('crm'), getCrmAccess(tenantSlug)]);
  if (!access.canView) return <ForbiddenNotice messages={messages} />;
  if (!isUuid(contactId)) notFound();

  const t = (k: string): string => msg(messages, k);
  const { caller, locale } = access;
  const contact = await orNotFound(caller.getContact({ tenantSlug, id: contactId }));
  const account = contact.accountId ? await orNull(caller.getAccount({ tenantSlug, id: contact.accountId })) : null;
  // Backend gap: listDeals has no contactId filter, so the contact's deals are found by scanning
  // the tenant's deals (bounded by fetchAll; `truncated` is surfaced to the user).
  const allDeals = await fetchAll((page) => caller.listDeals({ tenantSlug, page, pageSize: BULK_PAGE_SIZE }));
  const deals = allDeals.items.filter((d) => d.contactId === contact.id);
  const accounts = access.canManage ? await loadAccountOptions(caller, tenantSlug) : null;
  const base = `/app/${tenantSlug}/crm`;
  const search = await searchParams;
  const activity = await getCrmActivity(access.session, 'crm_contact', contactId, search.activityPage);
  const documents = await getCrmDocuments(access.session, 'contact', contactId, search);
  const basePath = `${base}/contacts/${contactId}`;

  return (
    <div className="p-6 max-w-4xl">
      <BackLink href={`${base}/contacts`} label={t('contacts.back')} />
      <h1 className="text-h2 font-bold text-ink mb-6">{contact.firstName} {contact.lastName}</h1>

      <DetailList items={[
        { label: t('contacts.fields.email'), value: contact.email ?? t('common.none') },
        { label: t('contacts.fields.phone'), value: contact.phone ?? t('common.none') },
        { label: t('contacts.fields.job_title'), value: contact.jobTitle ?? t('common.none') },
        { label: t('contacts.detail.account'), value: account
            ? <Link href={`${base}/accounts/${account.id}`} className={LINK}>{account.name}</Link>
            : t('contacts.no_account') },
        { label: t('contacts.fields.created'), value: contact.createdAt.toLocaleDateString(locale) },
      ]} />

      <section aria-labelledby="con-deals" className="mt-10">
        <h2 id="con-deals" className="text-subhead font-semibold text-ink mb-3">{t('contacts.detail.deals')} ({deals.length})</h2>
        {deals.length === 0 ? (
          <p className="text-hub-slate-600">{t('contacts.detail.deals_empty')}</p>
        ) : (
          <div className="rounded-lg border border-hub-slate-200 overflow-x-auto shadow-card">
            <table className="w-full text-body" aria-describedby={allDeals.truncated ? 'con-deals-note' : undefined}>
              <caption className="sr-only">{t('contacts.detail.deals')}</caption>
              <thead className="bg-hub-slate-100 text-hub-slate-600 text-small uppercase tracking-wide">
                <tr>
                  <th className={TH} scope="col">{t('deals.fields.title')}</th>
                  <th className={TH} scope="col">{t('deals.fields.stage')}</th>
                  <th className={TH} scope="col">{t('deals.fields.amount')}</th>
                  <th className={TH} scope="col">{t('deals.fields.expected_close')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hub-slate-200">
                {deals.map((d) => (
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
        {allDeals.truncated && <TruncatedNote messages={messages} count={allDeals.items.length} id="con-deals-note" />}
      </section>

      {accounts && (
        <section aria-labelledby="con-edit" className="mt-10 max-w-2xl">
          <h2 id="con-edit" className="text-subhead font-semibold text-ink mb-4">{t('contacts.detail.edit')}</h2>
          <TrpcProvider>
            <ContactForm tenantSlug={tenantSlug} messages={messages} accountOptions={accounts.options}
              accountHint={truncatedHint(messages, accounts.truncated, accounts.options.length)} contact={{
              id: contact.id, firstName: contact.firstName, lastName: contact.lastName,
              email: contact.email ?? '', phone: contact.phone ?? '', jobTitle: contact.jobTitle ?? '',
              accountId: contact.accountId ?? '',
            }} />
          </TrpcProvider>
        </section>
      )}
      <CrmActivity {...activity} basePath={basePath} t={t} />
      {documents && <CrmDocumentLinks {...documents} basePath={basePath} t={t} />}
    </div>
  );
}
