import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getOrganizationBySlug, withTenant, listAuditLog } from '@hub/db';
import { requireTenantPermission } from '@/lib/authorization';
import { getRequestLocale, getTranslations } from '@/lib/i18n';

interface Props {
  params: Promise<{ tenantSlug: string }>;
  searchParams: Promise<{ page?: string }>;
}

const PAGE_SIZE = 50;

/** Read-only, tenant-scoped audit trail (FR-IMP-05). Gated by platform.audit.view. */
export default async function AuditLogPage({ params, searchParams }: Props): Promise<React.ReactElement> {
  const { tenantSlug } = await params;
  await requireTenantPermission(tenantSlug, 'platform.audit.view');
  const { page: pageRaw } = await searchParams;
  const page = Math.max(0, Number.parseInt(pageRaw ?? '0', 10) || 0);

  const [org, t, locale] = await Promise.all([
    getOrganizationBySlug(tenantSlug),
    getTranslations('admin.audit'),
    getRequestLocale(),
  ]);
  if (!org) notFound();

  const entries = await withTenant(org.id, (db) => listAuditLog(db, PAGE_SIZE + 1, page * PAGE_SIZE));
  const hasNext = entries.length > PAGE_SIZE;
  const rows = entries.slice(0, PAGE_SIZE);

  const pageHref = (p: number): string => `/app/${tenantSlug}/admin/audit${p > 0 ? `?page=${p}` : ''}`;

  return (
    <div className="p-6 max-w-5xl">
      <div className="mb-6">
        <h1 className="text-h2 font-bold text-ink">{t('title')}</h1>
        <p className="text-hub-slate-600 mt-1">
          {t('subtitle')}
        </p>
      </div>

      {rows.length === 0 ? (
        <p className="text-hub-slate-600 py-16 text-center">{t('empty')}</p>
      ) : (
        <>
          <div className="rounded-lg border border-hub-slate-200 overflow-hidden shadow-card">
            <table className="w-full text-body" role="table">
              <thead className="bg-hub-slate-100 text-hub-slate-600 text-small uppercase tracking-wide">
                <tr>
                  <th className="px-4 py-3 text-left w-44" scope="col">{t('when')}</th>
                  <th className="px-4 py-3 text-left" scope="col">{t('action')}</th>
                  <th className="px-4 py-3 text-left w-40" scope="col">{t('entity')}</th>
                  <th className="px-4 py-3 text-left w-36" scope="col">{t('actor')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hub-slate-200">
                {rows.map((e) => (
                  <tr key={e.id} className="hover:bg-hub-slate-100/50 transition-colors align-top">
                    <td className="px-4 py-3 text-hub-slate-400 text-small whitespace-nowrap">
                      {e.createdAt.toLocaleString(locale)}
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
                    <td className="px-4 py-3 text-hub-slate-600 text-small">{e.actorId ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <nav className="flex items-center justify-between mt-4 text-small" aria-label={t('pagination')}>
            {page > 0 ? (
              <Link href={pageHref(page - 1)} className="text-primary hover:underline">
                ← {t('newer')}
              </Link>
            ) : (
              <span className="text-hub-slate-300">← {t('newer')}</span>
            )}
            <span className="text-hub-slate-400">{t('page').replace('{page}', String(page + 1))}</span>
            {hasNext ? (
              <Link href={pageHref(page + 1)} className="text-primary hover:underline">
                {t('older')} →
              </Link>
            ) : (
              <span className="text-hub-slate-300">{t('older')} →</span>
            )}
          </nav>
        </>
      )}
    </div>
  );
}
