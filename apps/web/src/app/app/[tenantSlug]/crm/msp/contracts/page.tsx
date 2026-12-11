import { hasPermission } from '@hub/core';
import { getTranslations } from '@/lib/i18n';
import { MspRecordList } from '@/components/crm/msp/record-list';
import { CRM_PAGE_SIZE } from '@/components/crm/record-list';
import { crmPageQuery, parseCrmPage } from '../../data';
import { getMspCaller } from '../data';

interface Props {
  params: Promise<{ tenantSlug: string }>;
  searchParams: Promise<{ page?: string | string[] }>;
}

export default async function MspContractsPage({ params, searchParams }: Props) {
  const { tenantSlug } = await params;
  const { session, caller } = await getMspCaller(tenantSlug);
  const page = parseCrmPage((await searchParams).page);
  const rows = await crmPageQuery(() =>
    caller.contracts.list({
      tenantSlug: session.tenantSlug,
      limit: CRM_PAGE_SIZE + 1,
      offset: page * CRM_PAGE_SIZE,
    }),
  );
  const t = await getTranslations('crm');
  return (
    <div className="p-6 max-w-5xl">
      <MspRecordList
        kind="contracts"
        tenantSlug={session.tenantSlug}
        records={rows.slice(0, CRM_PAGE_SIZE)}
        page={page}
        hasNext={rows.length > CRM_PAGE_SIZE}
        canManage={hasPermission(session.permissions, 'crm.record.manage')}
        permissions={session.permissions}
        t={t}
      />
    </div>
  );
}
