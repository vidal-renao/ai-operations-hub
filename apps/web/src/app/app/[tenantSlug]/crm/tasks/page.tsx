import { hasPermission } from '@hub/core';
import { getTranslations } from '@/lib/i18n';
import { WorkItemList } from '@/components/crm/work-item-list';
import { CRM_PAGE_SIZE } from '@/components/crm/record-list';
import { crmPageQuery, getCrmCaller, parseCrmPage, parseCrmQuery, parseTaskCompleted } from '../data';

interface Props {
  params: Promise<{ tenantSlug: string }>;
  searchParams: Promise<{ q?: string | string[]; page?: string | string[]; status?: string | string[] }>;
}

export default async function TasksPage({ params, searchParams }: Props) {
  const { tenantSlug } = await params;
  const { session, caller } = await getCrmCaller(tenantSlug);
  const search = await searchParams;
  const query = parseCrmQuery(search.q);
  const page = parseCrmPage(search.page);
  const completed = parseTaskCompleted(search.status);
  const rows = await crmPageQuery(() => caller.tasks.list({
    tenantSlug: session.tenantSlug, ...(query ? { query } : {}), ...(completed !== undefined ? { completed } : {}),
    limit: CRM_PAGE_SIZE + 1, offset: page * CRM_PAGE_SIZE,
  }));
  const t = await getTranslations('crm');
  return (
    <div className="p-6 max-w-5xl">
      <WorkItemList kind="tasks" tenantSlug={session.tenantSlug} records={rows.slice(0, CRM_PAGE_SIZE)}
        query={query} page={page} hasNext={rows.length > CRM_PAGE_SIZE}
        canManage={hasPermission(session.permissions, 'crm.record.manage')} {...(completed !== undefined ? { completed } : {})} t={t} />
    </div>
  );
}
