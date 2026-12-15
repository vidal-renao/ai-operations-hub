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
import { saveTaskAction } from '../../work-actions';

interface Props {
  params: Promise<{ tenantSlug: string; id: string }>;
  searchParams: Promise<{
    error?: string; activityPage?: string | string[];
    documentsPage?: string | string[]; documentPage?: string | string[];
    documentQuery?: string | string[]; documentError?: string | string[];
  }>;
}

export default async function TaskDetailPage({ params, searchParams }: Props) {
  const { tenantSlug, id } = await params;
  const { session, caller } = await getCrmCaller(tenantSlug);
  let record;
  try {
    record = await caller.tasks.get({ tenantSlug: session.tenantSlug, id });
  } catch (error) {
    if (error instanceof TRPCError && (error.code === 'NOT_FOUND' || error.code === 'BAD_REQUEST')) notFound();
    throw error;
  }
  const canManage = hasPermission(session.permissions, 'crm.record.manage');
  const t = await getTranslations('crm');
  const deals = canManage ? await crmPageQuery(() => caller.deals.options({ tenantSlug: session.tenantSlug })) : [];
  let dealName = t('no_deal');
  const dealId = record.dealId;
  if (dealId) {
    const deal = canManage
      ? deals.find((option) => option.id === dealId)
      : await crmPageQuery(() => caller.deals.get({ tenantSlug: session.tenantSlug, id: dealId }));
    dealName = deal?.title ?? t('no_deal');
  }
  const search = await searchParams;
  const { error, activityPage } = search;
  const activity = await getCrmActivity(session, 'crm_task', id, activityPage);
  const documents = await getCrmDocuments(session, 'task', id, search);
  const basePath = `/app/${session.tenantSlug}/crm/tasks/${id}`;
  return (
    <div className="p-6 max-w-3xl">
      <Link href={`/app/${session.tenantSlug}/crm/tasks`} className="text-primary text-small hover:underline">{t('back')}</Link>
      <h1 className="text-h2 font-bold text-ink my-6">{record.title}</h1>
      {error && <p role="alert" className="mb-5 text-warning">{t(error === 'invalid' ? 'errors.invalid' : 'errors.save_failed')}</p>}
      {canManage
        ? <WorkItemForm kind="tasks" tenantSlug={session.tenantSlug} record={record} deals={deals.map((deal) => ({ id: deal.id, label: deal.title }))} action={saveTaskAction} t={t} />
        : <WorkItemDetails record={record} dealName={dealName ?? t('no_deal')} t={t} />}
      <CrmActivity {...activity} basePath={basePath} t={t} />
      {documents && <CrmDocumentLinks {...documents} basePath={basePath} t={t} />}
    </div>
  );
}
