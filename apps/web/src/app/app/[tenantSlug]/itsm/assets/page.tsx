import { notFound } from 'next/navigation';
import { hasPermission } from '@hub/core';
import { getOrganizationBySlug, listAssets, withTenant } from '@hub/db';
import { getSession } from '@/lib/auth';
import { getPlatformText } from '@/lib/platform';
import { EMPTY_BOX, NoAccess, PageHeader, TABLE_HEAD, TABLE_WRAP, TH_CELL } from '@/components/page';

interface Props {
  params: Promise<{ tenantSlug: string }>;
}

export const dynamic = 'force-dynamic';

/** Read-only asset inventory of the tenant (ITSM). Gated by itsm.asset.manage. */
export default async function AssetsPage({ params }: Props): Promise<React.ReactElement> {
  const { tenantSlug } = await params;
  const { t } = await getPlatformText();
  const session = await getSession({ tenantSlug });
  if (!hasPermission(session.permissions, 'itsm.asset.manage')) {
    return <NoAccess title={t('common.no_access')} body={t('assets.forbidden')} />;
  }
  const org = await getOrganizationBySlug(tenantSlug);
  if (!org) notFound();
  const assets = await withTenant(org.id, (db) => listAssets(db, org.id));

  return (
    <div className="p-6 max-w-5xl">
      <PageHeader title={t('assets.title')} subtitle={`${t('assets.subtitle', { org: org.name })} ${t('common.read_only')}`} />
      {assets.length === 0 ? (
        <p className={EMPTY_BOX}>{t('assets.empty')}</p>
      ) : (
        <div className={TABLE_WRAP} tabIndex={0}>
          <table className="w-full text-body">
            <caption className="sr-only">{t('assets.caption', { org: org.name })}</caption>
            <thead className={TABLE_HEAD}>
              <tr>
                <th scope="col" className={TH_CELL}>{t('assets.name')}</th>
                <th scope="col" className={TH_CELL}>{t('assets.type')}</th>
                <th scope="col" className={TH_CELL}>{t('assets.serial')}</th>
                <th scope="col" className={TH_CELL}>{t('assets.status')}</th>
                <th scope="col" className={TH_CELL}>{t('assets.assigned_to')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-hub-slate-200">
              {assets.map((a) => (
                <tr key={a.id}>
                  <th scope="row" className="px-4 py-3 text-left font-normal text-ink">{a.name}</th>
                  <td className="px-4 py-3 text-hub-slate-600 capitalize">{a.type}</td>
                  <td className="px-4 py-3 text-hub-slate-600 font-mono text-small">{a.serialNumber ?? t('common.none')}</td>
                  <td className="px-4 py-3 text-hub-slate-600 capitalize">{a.status.replace(/_/g, ' ')}</td>
                  <td className="px-4 py-3 text-hub-slate-600">{a.assignedTo ?? t('common.none')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
