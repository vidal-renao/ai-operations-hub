import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getOrganizationBySlug, withTenant, listTickets } from '@hub/db';
import { getRequestLocale, getTranslations } from '@/lib/i18n';
import { requireTenantPermission } from '@/lib/authorization';

interface Props {
  params: Promise<{ tenantSlug: string }>;
  searchParams: Promise<{ status?: string; priority?: string }>;
}

const STATUS_COLORS: Record<string, string> = {
  open:        'bg-primary-bg text-primary',
  in_progress: 'bg-warning-bg text-warning',
  resolved:    'bg-success/10 text-success',
  closed:      'bg-hub-slate-100 text-hub-slate-600',
};

const PRIORITY_COLORS: Record<string, string> = {
  critical: 'text-red-600 font-semibold',
  high:     'text-warning font-semibold',
  medium:   'text-hub-slate-600',
  low:      'text-hub-slate-400',
};

export default async function TicketListPage({ params, searchParams }: Props) {
  const { tenantSlug } = await params;
  await requireTenantPermission(tenantSlug, 'itsm.ticket.view');
  const { status, priority } = await searchParams;

  const [t, locale, org] = await Promise.all([
    getTranslations('itsm.tickets'),
    getRequestLocale(),
    getOrganizationBySlug(tenantSlug),
  ]);

  if (!org) notFound();

  const filters: { status?: string | undefined; priority?: string | undefined } = {};
  if (status)   filters['status']   = status;
  if (priority) filters['priority'] = priority;
  const tickets = await withTenant(org.id, (db) => listTickets(db, org.id, filters));

  const STATUSES = ['open', 'in_progress', 'resolved', 'closed'] as const;
  const PRIORITIES = ['low', 'medium', 'high', 'critical'] as const;

  function filterHref(key: string, value: string | undefined) {
    const sp = new URLSearchParams();
    if (key !== 'status'   && status)   sp.set('status', status);
    if (key !== 'priority' && priority) sp.set('priority', priority);
    if (value) sp.set(key, value);
    const q = sp.toString();
    return `/app/${tenantSlug}/itsm/tickets${q ? `?${q}` : ''}`;
  }

  return (
    <div className="p-6 max-w-5xl">
      {/* Header */}
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-h2 font-bold text-ink">{t('title')}</h1>
        <Link
          href={`/app/${tenantSlug}/itsm/tickets/new`}
          className="px-4 py-2 rounded-md bg-primary text-white text-body font-medium hover:opacity-90 transition-opacity"
          aria-label={t('new')}
        >
          {t('new')}
        </Link>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap gap-2 mb-6" role="group" aria-label={t('filters.label')}>
        {/* Status filter */}
        <div className="flex gap-1 flex-wrap">
          <Link
            href={filterHref('status', undefined)}
            className={`px-3 py-1 rounded-pill text-small border ${!status ? 'bg-ink text-white border-ink' : 'border-hub-slate-300 text-hub-slate-600 hover:border-ink'}`}
          >
            {t('filters.all_statuses')}
          </Link>
          {STATUSES.map(s => (
            <Link
              key={s}
              href={filterHref('status', s)}
              className={`px-3 py-1 rounded-pill text-small border ${status === s ? 'bg-ink text-white border-ink' : 'border-hub-slate-300 text-hub-slate-600 hover:border-ink'}`}
            >
              {t(`status.${s}`)}
            </Link>
          ))}
        </div>

        <div className="w-px bg-hub-slate-200 mx-1" aria-hidden />

        {/* Priority filter */}
        <div className="flex gap-1 flex-wrap">
          <Link
            href={filterHref('priority', undefined)}
            className={`px-3 py-1 rounded-pill text-small border ${!priority ? 'bg-ink text-white border-ink' : 'border-hub-slate-300 text-hub-slate-600 hover:border-ink'}`}
          >
            {t('filters.all_priorities')}
          </Link>
          {PRIORITIES.map(p => (
            <Link
              key={p}
              href={filterHref('priority', p)}
              className={`px-3 py-1 rounded-pill text-small border ${priority === p ? 'bg-ink text-white border-ink' : 'border-hub-slate-300 text-hub-slate-600 hover:border-ink'}`}
            >
              {t(`priority.${p}`)}
            </Link>
          ))}
        </div>
      </div>

      {/* Table */}
      {tickets.length === 0 ? (
        <p className="text-hub-slate-600 py-16 text-center">{t('empty')}</p>
      ) : (
        <div className="rounded-lg border border-hub-slate-200 overflow-hidden shadow-card">
          <table className="w-full text-body" role="table">
            <thead className="bg-hub-slate-100 text-hub-slate-600 text-small uppercase tracking-wide">
              <tr>
                <th className="px-4 py-3 text-left w-24" scope="col">{t('fields.number')}</th>
                <th className="px-4 py-3 text-left" scope="col">{t('fields.title')}</th>
                <th className="px-4 py-3 text-left w-32" scope="col">{t('fields.status')}</th>
                <th className="px-4 py-3 text-left w-28" scope="col">{t('fields.priority')}</th>
                <th className="px-4 py-3 text-left w-36" scope="col">{t('fields.created')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-hub-slate-200">
              {tickets.map(ticket => (
                <tr key={ticket.id} className="hover:bg-hub-slate-100/50 transition-colors">
                  <td className="px-4 py-3 text-hub-slate-400 font-mono text-small">
                    {ticket.ticketNumber}
                  </td>
                  <td className="px-4 py-3">
                    <Link
                      href={`/app/${tenantSlug}/itsm/tickets/${ticket.id}`}
                      className="text-ink font-medium hover:text-primary transition-colors"
                    >
                      {ticket.title}
                    </Link>
                  </td>
                  <td className="px-4 py-3">
                    <span className={`inline-flex px-2 py-0.5 rounded-pill text-small ${STATUS_COLORS[ticket.status] ?? ''}`}>
                      {t(`status.${ticket.status}`)}
                    </span>
                  </td>
                  <td className={`px-4 py-3 text-small ${PRIORITY_COLORS[ticket.priority] ?? ''}`}>
                    {t(`priority.${ticket.priority}`)}
                  </td>
                  <td className="px-4 py-3 text-hub-slate-400 text-small">
                    {ticket.createdAt.toLocaleDateString(locale)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
