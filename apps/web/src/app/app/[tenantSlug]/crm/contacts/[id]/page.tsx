import Link from 'next/link';
import { notFound } from 'next/navigation';
import { TRPCError } from '@trpc/server';
import { hasPermission } from '@hub/core';
import { getTranslations } from '@/lib/i18n';
import { RecordForm, RecordDetails } from '@/components/crm/record-form';
import { CrmActivity } from '@/components/crm/activity';
import { CrmDocumentLinks } from '@/components/crm/document-links';
import { getCrmCaller } from '../../data';
import { getCrmActivity } from '../../activity-data';
import { getCrmDocuments } from '../../document-data';
import { saveContactAction } from '../../actions';

interface Props {
  params: Promise<{ tenantSlug: string; id: string }>;
  searchParams: Promise<{
    error?: string; activityPage?: string | string[];
    documentsPage?: string | string[]; documentPage?: string | string[];
    documentQuery?: string | string[]; documentError?: string | string[];
  }>;
}

export default async function ContactDetailPage({ params, searchParams }: Props) {
  const { tenantSlug, id } = await params;
  const { session, caller } = await getCrmCaller(tenantSlug);
  let record;
  try {
    record = await caller.contacts.get({ tenantSlug: session.tenantSlug, id });
  } catch (error) {
    if (error instanceof TRPCError && (error.code === 'NOT_FOUND' || error.code === 'BAD_REQUEST')) notFound();
    throw error;
  }
  const canManage = hasPermission(session.permissions, 'crm.record.manage');
  const t = await getTranslations('crm');
  const accounts = canManage ? await caller.accounts.options({ tenantSlug: session.tenantSlug }) : [];
  let accountName = t('no_account');
  if (record.accountId) {
    const account = canManage
      ? accounts.find((item) => item.id === record.accountId)
      : await caller.accounts.get({ tenantSlug: session.tenantSlug, id: record.accountId });
    accountName = account?.name ?? t('no_account');
  }
  const search = await searchParams;
  const { error, activityPage } = search;
  const activity = await getCrmActivity(session, 'crm_contact', id, activityPage);
  const documents = await getCrmDocuments(session, 'contact', id, search);
  const basePath = `/app/${session.tenantSlug}/crm/contacts/${id}`;
  return (
    <div className="p-6 max-w-3xl">
      <Link href={`/app/${session.tenantSlug}/crm/contacts`} className="text-primary text-small hover:underline">{t('back')}</Link>
      <h1 className="text-h2 font-bold text-ink my-6">{record.name}</h1>
      {error && <p role="alert" className="mb-5 text-warning">{t(error === 'invalid' ? 'errors.invalid' : 'errors.save_failed')}</p>}
      {canManage
        ? <RecordForm kind="contacts" tenantSlug={session.tenantSlug} record={record} accounts={accounts} action={saveContactAction} t={t} />
        : <RecordDetails record={record} accountName={accountName} t={t} />}
      <CrmActivity {...activity} basePath={basePath} t={t} />
      {documents && <CrmDocumentLinks {...documents} basePath={basePath} t={t} />}
    </div>
  );
}
