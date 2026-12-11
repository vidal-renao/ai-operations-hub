import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getMessages } from '@/lib/i18n';
import { msg } from '@/lib/i18n-client';
import { TrpcProvider } from '@/lib/trpc/provider';
import { formatDate, formatMoney } from '@/lib/crm/format';
import { isUuid } from '@/lib/crm/list-params';
import { getCrmAccess, loadAccountOptions, loadContactOptions, orNotFound, orNull } from '@/lib/crm/server';
import { DealForm } from '@/components/crm/deal-form';
import { CrmActivity } from '@/components/crm/activity';
import { CrmDocumentLinks } from '@/components/crm/document-links';
import { getCrmActivity } from '../../activity-data';
import { getCrmDocuments } from '../../document-data';
import { DealStageForm } from '@/components/crm/deal-stage-form';
import { BackLink, DetailList, ForbiddenNotice, LINK, StageBadge, truncatedHint } from '@/components/crm/ui';

interface Props {
  params: Promise<{ tenantSlug: string; dealId: string }>;
  searchParams: Promise<{
    activityPage?: string | string[]; documentsPage?: string | string[];
    documentPage?: string | string[]; documentQuery?: string | string[];
    documentError?: string | string[];
  }>;
}

export const dynamic = 'force-dynamic';

export default async function DealDetailPage({ params, searchParams }: Props): Promise<React.ReactElement> {
  const { tenantSlug, dealId } = await params;
  const [messages, access] = await Promise.all([getMessages('crm'), getCrmAccess(tenantSlug)]);
  if (!access.canView) return <ForbiddenNotice messages={messages} />;
  if (!isUuid(dealId)) notFound();

  const t = (k: string): string => msg(messages, k);
  const { caller, locale } = access;
  const deal = await orNotFound(caller.getDeal({ tenantSlug, id: dealId }));
  const [account, contact] = await Promise.all([
    orNull(caller.getAccount({ tenantSlug, id: deal.accountId })),
    deal.contactId ? orNull(caller.getContact({ tenantSlug, id: deal.contactId })) : Promise.resolve(null),
  ]);
  const options = access.canManage
    ? await Promise.all([loadAccountOptions(caller, tenantSlug), loadContactOptions(caller, tenantSlug)])
    : null;
  const base = `/app/${tenantSlug}/crm`;
  const search = await searchParams;
  const activity = await getCrmActivity(access.session, 'crm_deal', dealId, search.activityPage);
  const documents = await getCrmDocuments(access.session, 'deal', dealId, search);
  const basePath = `${base}/deals/${dealId}`;

  return (
    <div className="p-6 max-w-3xl">
      <BackLink href={`${base}/deals`} label={t('deals.back')} />
      <h1 className="text-h2 font-bold text-ink mb-6">{deal.title}</h1>

      <DetailList items={[
        { label: t('deals.fields.stage'), value: <StageBadge stage={deal.stage} messages={messages} /> },
        { label: t('deals.fields.amount'), value: formatMoney(deal.amount, deal.currency, locale) },
        { label: t('deals.fields.account'), value: account
            ? <Link href={`${base}/accounts/${account.id}`} className={LINK}>{account.name}</Link>
            : t('common.none') },
        { label: t('deals.fields.contact'), value: contact
            ? <Link href={`${base}/contacts/${contact.id}`} className={LINK}>{contact.firstName} {contact.lastName}</Link>
            : t('deals.no_contact') },
        { label: t('deals.fields.expected_close'), value: deal.expectedCloseDate ? formatDate(deal.expectedCloseDate, locale) : t('common.none') },
        { label: t('deals.fields.created'), value: deal.createdAt.toLocaleDateString(locale) },
      ]} />

      {access.canManage && (
        <section aria-labelledby="deal-stage-change" className="mt-10 max-w-2xl">
          <h2 id="deal-stage-change" className="text-subhead font-semibold text-ink mb-4">{t('deals.stage_form.title')}</h2>
          <TrpcProvider>
            <DealStageForm tenantSlug={tenantSlug} dealId={deal.id} currentStage={deal.stage} messages={messages} />
          </TrpcProvider>
        </section>
      )}

      {options && (
        <section aria-labelledby="deal-edit" className="mt-10 max-w-2xl">
          <h2 id="deal-edit" className="text-subhead font-semibold text-ink mb-4">{t('deals.detail.edit')}</h2>
          <TrpcProvider>
            <DealForm tenantSlug={tenantSlug} messages={messages} accountOptions={options[0].options} contactOptions={options[1].options}
              accountHint={truncatedHint(messages, options[0].truncated, options[0].options.length)}
              contactHint={truncatedHint(messages, options[1].truncated, options[1].options.length)} deal={{
              id: deal.id, title: deal.title, accountId: deal.accountId, contactId: deal.contactId ?? '',
              stage: deal.stage, amount: deal.amount, currency: deal.currency, expectedCloseDate: deal.expectedCloseDate ?? '',
            }} />
          </TrpcProvider>
        </section>
      )}
      <CrmActivity {...activity} basePath={basePath} t={t} />
      {documents && <CrmDocumentLinks {...documents} basePath={basePath} t={t} />}
    </div>
  );
}
