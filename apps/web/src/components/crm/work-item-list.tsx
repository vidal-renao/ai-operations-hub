import Link from 'next/link';
import { CrmNavigation } from './navigation';
import { DateTimeValue } from './date-time';
import type { CrmDeal, CrmTask } from './work-item-form';

interface Props {
  kind: 'deals' | 'tasks';
  tenantSlug: string;
  records: (CrmDeal | CrmTask)[];
  query: string;
  page: number;
  hasNext: boolean;
  canManage: boolean;
  completed?: boolean;
  t: (key: string) => string;
}

export function WorkItemList({ kind, tenantSlug, records, query, page, hasNext, canManage, completed, t }: Props) {
  const base = `/app/${tenantSlug}/crm/${kind}`;
  const status = completed === undefined ? 'all' : completed ? 'completed' : 'pending';
  function pageHref(nextPage: number): string {
    const params = new URLSearchParams();
    if (query) params.set('q', query);
    if (nextPage) params.set('page', String(nextPage));
    if (kind === 'tasks' && status !== 'all') params.set('status', status);
    const search = params.toString();
    return search ? `${base}?${search}` : base;
  }
  return (
    <>
      <header className="flex items-center justify-between gap-4 flex-wrap mb-6">
        <h1 className="text-h2 font-bold text-ink">{t(`${kind}.title`)}</h1>
        {canManage && <Link href={`${base}/new`} className="rounded-md bg-primary px-4 py-2 font-semibold text-white">{t(`${kind}.new`)}</Link>}
      </header>
      <CrmNavigation tenantSlug={tenantSlug} current={kind} t={t} />
      <form method="get" className="flex gap-3 flex-wrap mb-6 max-w-2xl items-end">
        <div className="flex-1 min-w-48">
          <label htmlFor="crm-search" className="block text-small mb-1">{t('work_search_label')}</label>
          <input id="crm-search" name="q" type="search" maxLength={320} defaultValue={query} className="w-full rounded-md border border-hub-slate-300 px-3 py-2 focus:outline-none focus:ring-2 focus:ring-primary/50" />
        </div>
        {kind === 'tasks' && <div>
          <label htmlFor="crm-status" className="block text-small mb-1">{t('fields.status')}</label>
          <select id="crm-status" name="status" defaultValue={status} className="rounded-md border border-hub-slate-300 bg-white px-3 py-2">
            <option value="all">{t('tasks.all')}</option><option value="pending">{t('tasks.pending')}</option><option value="completed">{t('tasks.completed')}</option>
          </select>
        </div>}
        <button type="submit" className="rounded-md border border-hub-slate-300 px-4 py-2 text-body font-medium">{t('search')}</button>
      </form>
      {records.length === 0 ? <p className="py-12 text-body text-hub-slate-600">{t('empty')}</p> : (
        <div className="overflow-x-auto rounded-lg border border-hub-slate-200 bg-white">
          <table className="w-full text-left text-body">
            <thead className="bg-hub-slate-100 text-small text-hub-slate-600"><tr>
              <th scope="col" className="px-4 py-3">{t('fields.title')}</th>
              {kind === 'tasks' ? <><th scope="col" className="px-4 py-3">{t('fields.status')}</th><th scope="col" className="px-4 py-3">{t('fields.due_at')}</th></> : <th scope="col" className="px-4 py-3">{t('fields.notes')}</th>}
            </tr></thead>
            <tbody>{records.map((record) => <tr key={record.id} className="border-t border-hub-slate-200">
              <td className="px-4 py-3"><Link href={`${base}/${record.id}`} className="text-primary font-medium hover:underline">{record.title}</Link></td>
              {'completed' in record ? <>
                <td className="px-4 py-3">{t(record.completed ? 'tasks.completed' : 'tasks.pending')}</td>
                <td className="px-4 py-3">{record.dueAt ? <DateTimeValue value={record.dueAt} /> : t('no_due_date')}</td>
              </> : <td className="px-4 py-3"><span className="line-clamp-2 break-words">{record.notes || '—'}</span></td>}
            </tr>)}</tbody>
          </table>
        </div>
      )}
      {(page > 0 || hasNext) && <nav aria-label={t('pagination')} className="flex justify-between mt-5 text-small">
        {page > 0 ? <Link href={pageHref(page - 1)} className="text-primary hover:underline">{t('previous')}</Link> : <span />}
        {hasNext && <Link href={pageHref(page + 1)} className="text-primary hover:underline">{t('next')}</Link>}
      </nav>}
    </>
  );
}
