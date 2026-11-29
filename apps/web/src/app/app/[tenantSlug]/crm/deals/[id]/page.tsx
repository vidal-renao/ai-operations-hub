import Link from 'next/link';
import { notFound } from 'next/navigation';
import { TRPCError } from '@trpc/server';
import { hasPermission } from '@hub/core';
import { getTranslations } from '@/lib/i18n';
import { WorkItemForm, WorkItemDetails } from '@/components/crm/work-item-form';
import { CrmActivity } from '@/components/crm/activity';
import { CrmDocumentLinks } from '@/components/crm/document-links';
import { crmPageQuery, getCrmCaller } from '../../data';
import { getCrmActivity } from '../../activity-data';
import { getCrmDocuments } from '../../document-data';
import { saveDealAction } from '../../work-actions';

interface Props {
  params: Promise<{ tenantSlug: string; id: string }>;
  searchParams: Promise<{
    error?: string; activityPage?: string | string[];
    documentsPage?: string | string[]; documentPage?: string | string[];
    documentQuery?: string | string[]; documentError?: string | string[];
  }>;
}

export default async function DealDetailPage({ params, searchParams }: Props) {
  const { tenantSlug, id } = await params;
  const { session, caller } = await getCrmCaller(tenantSlug);
  let record;
  try {
    record = await caller.deals.get({ tenantSlug: session.tenantSlug, id });
  } catch (error) {
    if (error instanceof TRPCError && (error.code === 'NOT_FOUND' || error.code === 'BAD_REQUEST')) notFound();
    throw error;
  }
  const canManage = hasPermission(session.permissions, 'crm.record.manage');
  const t = await getTranslations('crm');
  const [accounts, contacts] = canManage ? await crmPageQuery(() => Promise.all([
    caller.accounts.options({ tenantSlug: session.tenantSlug }),
    caller.contacts.options({ tenantSlug: session.tenantSlug }),
  ])) : [[], []] as const;
  let accountName = t('no_account');
  const accountId = record.accountId;
  if (accountId) {
    const account = canManage
      ? accounts.find((option) => option.id === accountId)
      : await crmPageQuery(() => caller.accounts.get({ tenantSlug: session.tenantSlug, id: accountId }));
    accountName = account?.name ?? t('no_account');
  }
  let contactName = t('no_contact');
  const contactId = record.contactId;
  if (contactId) {
    const contact = canManage
      ? contacts.find((option) => option.id === contactId)
      : await crmPageQuery(() => caller.contacts.get({ tenantSlug: session.tenantSlug, id: contactId }));
    contactName = contact?.name ?? t('no_contact');
  }
  const search = await searchParams;
  const { error, activityPage } = search;
  const activity = await getCrmActivity(session, 'crm_deal', id, activityPage);
  const documents = await getCrmDocuments(session, 'deal', id, search);
  const basePath = `/app/${session.tenantSlug}/crm/deals/${id}`;
  return (
    <div className="p-6 max-w-3xl">
      <Link href={`/app/${session.tenantSlug}/crm/deals`} className="text-primary text-small hover:underline">{t('back')}</Link>
      <h1 className="text-h2 font-bold text-ink my-6">{record.title}</h1>
      {error && <p role="alert" className="mb-5 text-warning">{t(error === 'invalid' ? 'errors.invalid' : 'errors.save_failed')}</p>}
      {canManage
        ? <WorkItemForm kind="deals" tenantSlug={session.tenantSlug} record={record} accounts={accounts.map((account) => ({ id: account.id, label: account.name }))} contacts={contacts.map((contact) => ({ id: contact.id, label: contact.name }))} action={saveDealAction} t={t} />
        : <WorkItemDetails record={record} accountName={accountName ?? t('no_account')} contactName={contactName ?? t('no_contact')} t={t} />}
      <CrmActivity {...activity} basePath={basePath} t={t} />
      {documents && <CrmDocumentLinks {...documents} basePath={basePath} t={t} />}
    </div>
  );
}
