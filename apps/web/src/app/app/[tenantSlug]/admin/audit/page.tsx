import { requireTenantAccess } from '@/app/app/[tenantSlug]/authorize';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { hasPermission } from '@hub/core';
import { getOrganizationBySlug, withTenant, listAuditLog } from '@hub/db';
import { getPlatformText } from '@/lib/platform';
import { EMPTY_BOX, NoAccess, PageHeader, TABLE_HEAD, TABLE_WRAP, TH_CELL } from '@/components/page';

interface Props {
  params: Promise<{ tenantSlug: string }>;
  searchParams: Promise<{ page?: string }>;
}

const PAGE_SIZE = 50;
const MAX_PAGE = 1000; // bounds OFFSET cost for hostile ?page= values

/** Read-only, tenant-scoped audit trail (FR-IMP-05). Gated by platform.audit.view. */
export default async function AuditLogPage({ params, searchParams }: Props): Promise<React.ReactElement> {
  const { tenantSlug } = await params;
  const session = await requireTenantAccess(tenantSlug, 'platform.audit.view');
  const { page: pageRaw } = await searchParams;
  const page = Math.min(MAX_PAGE, Math.max(0, Number.parseInt(pageRaw ?? '0', 10) || 0));

  const { t, locale } = await getPlatformText();
  if (!hasPermission(session.permissions, 'platform.audit.view')) {
    return <NoAccess title={t('common.no_access')} body={t('audit.forbidden')} />;
  }

  const org = await getOrganizationBySlug(tenantSlug);
  if (!org) notFound();

  const entries = await withTenant(org.id, (db) => listAuditLog(db, org.id, PAGE_SIZE + 1, page * PAGE_SIZE));
  const hasNext = entries.length > PAGE_SIZE;
  const rows = entries.slice(0, PAGE_SIZE);

  const pageHref = (p: number): string => `/app/${tenantSlug}/admin/audit${p > 0 ? `?page=${p}` : ''}`;

  return (
    <div className="p-6 max-w-5xl">
      <PageHeader title={t('audit.title')} subtitle={t('audit.subtitle')} />

      {rows.length === 0 ? (
        <p className={EMPTY_BOX}>{t('audit.empty')}</p>
      ) : (
        <>
          <div className={TABLE_WRAP}>
            <table className="w-full text-body">
              <thead className={TABLE_HEAD}>
                <tr>
                  <th className={`${TH_CELL} w-44`} scope="col">{t('audit.when')}</th>
                  <th className={TH_CELL} scope="col">{t('audit.action')}</th>
                  <th className={`${TH_CELL} w-40`} scope="col">{t('audit.entity')}</th>
                  <th className={`${TH_CELL} w-36`} scope="col">{t('audit.actor')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hub-slate-200">
                {rows.map((e) => (
                  <tr key={e.id} className="hover:bg-hub-slate-100/50 transition-colors align-top">
                    <td className="px-4 py-3 text-hub-slate-400 text-small whitespace-nowrap">
                      {e.createdAt.toLocaleString(locale === 'es' ? 'es-CH' : 'en-CH')}
                    </td>
                    <td className="px-4 py-3">
                      <span className="font-mono text-small text-ink">{e.action}</span>
                    </td>
                    <td className="px-4 py-3 text-hub-slate-600 text-small">
                      {e.entityType}
                      <span className="block text-hub-slate-400 font-mono truncate" title={e.entityId}>
                        {e.entityId.slice(0, 8)}…
                      </span>
                    </td>
                    <td className="px-4 py-3 text-hub-slate-600 text-small">{e.actorId ?? t('common.none')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <nav className="flex items-center justify-between mt-4 text-small" aria-label={t('audit.pagination')}>
            {page > 0 ? (
              <Link href={pageHref(page - 1)} className="text-primary hover:underline">
                <span aria-hidden="true">← </span>{t('audit.newer')}
              </Link>
            ) : (
              <span className="text-hub-slate-300"><span aria-hidden="true">← </span>{t('audit.newer')}</span>
            )}
            <span className="text-hub-slate-400">{t('audit.page', { page: page + 1 })}</span>
            {hasNext ? (
              <Link href={pageHref(page + 1)} className="text-primary hover:underline">
                {t('audit.older')}<span aria-hidden="true"> →</span>
              </Link>
            ) : (
              <span className="text-hub-slate-300">{t('audit.older')}<span aria-hidden="true"> →</span></span>
            )}
          </nav>
        </>
      )}
    </div>
  );
}
