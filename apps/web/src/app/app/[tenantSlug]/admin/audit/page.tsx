import Link from 'next/link';
import { notFound } from 'next/navigation';
import { hasPermission } from '@hub/core';
import { getOrganizationBySlug, withTenant, listAuditLog } from '@hub/db';
import { getSession } from '@/lib/auth';

interface Props {
  params: Promise<{ tenantSlug: string }>;
  searchParams: Promise<{ page?: string }>;
}

const PAGE_SIZE = 50;

/** Read-only, tenant-scoped audit trail (FR-IMP-05). Gated by platform.audit.view. */
export default async function AuditLogPage({ params, searchParams }: Props): Promise<React.ReactElement> {
  const { tenantSlug } = await params;
  const { page: pageRaw } = await searchParams;
  const page = Math.max(0, Number.parseInt(pageRaw ?? '0', 10) || 0);

  const session = getSession({ tenantSlug });
  if (!hasPermission(session.permissions, 'platform.audit.view')) {
    return (
      <div className="p-6 max-w-2xl">
        <div className="rounded-lg border border-hub-slate-200 bg-white shadow-card p-6">
          <h1 className="text-h2 font-bold text-ink">No access</h1>
          <p className="text-hub-slate-600 mt-2">You do not have permission to view the audit log.</p>
        </div>
      </div>
    );
  }

  const org = await getOrganizationBySlug(tenantSlug);
  if (!org) notFound();

  const entries = await withTenant(org.id, (db) => listAuditLog(db, org.id, PAGE_SIZE + 1, page * PAGE_SIZE));
  const hasNext = entries.length > PAGE_SIZE;
  const rows = entries.slice(0, PAGE_SIZE);

  const pageHref = (p: number): string => `/app/${tenantSlug}/admin/audit${p > 0 ? `?page=${p}` : ''}`;

  return (
    <div className="p-6 max-w-5xl">
      <div className="mb-6">
        <h1 className="text-h2 font-bold text-ink">Audit log</h1>
        <p className="text-hub-slate-600 mt-1">
          Every mutation, immutable and tenant-scoped. Newest first.
        </p>
      </div>

      {rows.length === 0 ? (
        <p className="text-hub-slate-600 py-16 text-center">No activity recorded yet.</p>
      ) : (
        <>
          <div className="rounded-lg border border-hub-slate-200 overflow-hidden shadow-card">
            <table className="w-full text-body" role="table">
              <thead className="bg-hub-slate-100 text-hub-slate-600 text-small uppercase tracking-wide">
                <tr>
                  <th className="px-4 py-3 text-left w-44" scope="col">When</th>
                  <th className="px-4 py-3 text-left" scope="col">Action</th>
                  <th className="px-4 py-3 text-left w-40" scope="col">Entity</th>
                  <th className="px-4 py-3 text-left w-36" scope="col">Actor</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hub-slate-200">
                {rows.map((e) => (
                  <tr key={e.id} className="hover:bg-hub-slate-100/50 transition-colors align-top">
                    <td className="px-4 py-3 text-hub-slate-400 text-small whitespace-nowrap">
                      {e.createdAt.toLocaleString()}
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

          <nav className="flex items-center justify-between mt-4 text-small" aria-label="Pagination">
            {page > 0 ? (
              <Link href={pageHref(page - 1)} className="text-primary hover:underline">
                ← Newer
              </Link>
            ) : (
              <span className="text-hub-slate-300">← Newer</span>
            )}
            <span className="text-hub-slate-400">Page {page + 1}</span>
            {hasNext ? (
              <Link href={pageHref(page + 1)} className="text-primary hover:underline">
                Older →
              </Link>
            ) : (
              <span className="text-hub-slate-300">Older →</span>
            )}
          </nav>
        </>
      )}
    </div>
  );
}
