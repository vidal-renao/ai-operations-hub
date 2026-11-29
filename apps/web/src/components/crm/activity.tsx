import Link from 'next/link';

export interface CrmActivityEntry {
  id: string;
  action: string;
  actorId: string | null;
  createdAt: string;
}

interface Props {
  entries: readonly CrmActivityEntry[];
  page: number;
  hasNext: boolean;
  basePath: string;
  t: (key: string) => string;
}

export function CrmActivity({ entries, page, hasNext, basePath, t }: Props) {
  const pageUrl = (value: number) => `${basePath}?activityPage=${value}`;
  return (
    <section aria-label={t('activity.title')} className="mt-8 border-t border-hub-slate-200 pt-6">
      <h2 className="text-h3 font-semibold text-ink mb-4">{t('activity.title')}</h2>
      {entries.length === 0 ? (
        <p className="text-hub-slate-600">{t('activity.empty')}</p>
      ) : (
        <ol className="space-y-3">
          {entries.map((entry) => (
            <li key={entry.id} className="rounded-lg border border-hub-slate-200 bg-white p-3 text-small">
              <span className="font-medium text-ink">{
                entry.action.endsWith('.create') ? t('activity.create')
                  : entry.action.endsWith('.update') ? t('activity.update') : entry.action
              }</span>
              <time dateTime={entry.createdAt} className="ml-3 text-hub-slate-600">
                {entry.createdAt.replace('T', ' ').slice(0, 16)} UTC
              </time>
              {entry.actorId && <div className="text-hub-slate-600">{t('activity.actor')}: {entry.actorId}</div>}
            </li>
          ))}
        </ol>
      )}
      {(page > 0 || hasNext) && (
        <nav aria-label={t('activity.title')} className="mt-4 flex gap-4 text-primary text-small">
          {page > 0 && <Link href={pageUrl(page - 1)}>{t('previous')}</Link>}
          {hasNext && <Link href={pageUrl(page + 1)}>{t('next')}</Link>}
        </nav>
      )}
    </section>
  );
}
