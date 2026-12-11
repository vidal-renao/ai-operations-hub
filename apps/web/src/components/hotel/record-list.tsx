import Link from 'next/link';
import { HotelNavigation } from './navigation';

export interface HotelListItem {
  id: string;
  title: string;
  detail: string | null;
  checkIn?: string | null;
  checkOut?: string | null;
}

export function HotelRecordList({
  kind,
  tenantSlug,
  items,
  query,
  page,
  hasNext,
  canManage,
  t,
}: {
  kind: 'guests' | 'rooms' | 'reservations';
  tenantSlug: string;
  items: HotelListItem[];
  query: string;
  page: number;
  hasNext: boolean;
  canManage: boolean;
  t: (key: string) => string;
}) {
  const base = `/app/${tenantSlug}/hotel/${kind}`;
  function pageHref(next: number): string {
    const search = new URLSearchParams();
    if (query) search.set('q', query);
    if (next > 0) search.set('page', String(next));
    const suffix = search.toString();
    return suffix ? `${base}?${suffix}` : base;
  }
  return (
    <>
      <header className="flex justify-between items-center gap-4 flex-wrap mb-6">
        <h1 className="text-h2 font-bold text-ink">{t(`${kind}.title`)}</h1>
        {canManage && (
          <Link
            href={`${base}/new`}
            className="rounded-md bg-primary px-4 py-2 font-semibold text-white"
          >
            {t(`${kind}.new`)}
          </Link>
        )}
      </header>
      <HotelNavigation tenantSlug={tenantSlug} current={kind} t={t} canManage={canManage} />
      <form method="get" className="flex gap-3 mb-6 max-w-xl items-end">
        <div className="flex-1">
          <label htmlFor="hotel-search" className="block text-small mb-1">
            {t('search_label')}
          </label>
          <input
            id="hotel-search"
            name="q"
            type="search"
            maxLength={320}
            defaultValue={query}
            className="w-full rounded-md border border-hub-slate-300 px-3 py-2 focus:outline-none focus:ring-2 focus:ring-primary/50"
          />
        </div>
        <button
          type="submit"
          className="rounded-md border border-hub-slate-300 px-4 py-2 font-medium"
        >
          {t('search')}
        </button>
      </form>
      {items.length === 0 ? (
        <p className="py-12 text-body text-hub-slate-600">{t('empty')}</p>
      ) : (
        <div className="rounded-lg border border-hub-slate-200 overflow-x-auto">
          <table className="w-full text-left text-body">
            <thead className="bg-hub-slate-100 text-small">
              <tr>
                <th scope="col" className="p-3">
                  {t(
                    kind === 'guests'
                      ? 'guests.contact'
                      : kind === 'rooms'
                        ? 'rooms.label'
                        : 'reservations.name',
                  )}
                </th>
                <th scope="col" className="p-3">
                  {t(
                    kind === 'guests'
                      ? 'preferences'
                      : kind === 'rooms'
                        ? 'rooms.type'
                        : 'reservations.status',
                  )}
                </th>
                {kind === 'reservations' && (
                  <>
                    <th scope="col" className="p-3">
                      {t('reservations.check_in')}
                    </th>
                    <th scope="col" className="p-3">
                      {t('reservations.check_out')}
                    </th>
                  </>
                )}
              </tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <tr key={item.id} className="border-t border-hub-slate-200">
                  <td className="p-3">
                    <Link
                      href={`${base}/${item.id}`}
                      className="text-primary font-medium hover:underline"
                    >
                      {item.title}
                    </Link>
                  </td>
                  <td className="p-3">
                    <span className="line-clamp-2 break-words">{item.detail || '—'}</span>
                  </td>
                  {kind === 'reservations' && (
                    <>
                      <td className="p-3">
                        {item.checkIn ? <time dateTime={item.checkIn}>{item.checkIn}</time> : '—'}
                      </td>
                      <td className="p-3">
                        {item.checkOut ? (
                          <time dateTime={item.checkOut}>{item.checkOut}</time>
                        ) : (
                          '—'
                        )}
                      </td>
                    </>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {(page > 0 || hasNext) && (
        <nav aria-label={t('pagination')} className="flex justify-between mt-5 text-small">
          {page > 0 ? (
            <Link href={pageHref(page - 1)} className="text-primary">
              {t('previous')}
            </Link>
          ) : (
            <span />
          )}
          {hasNext && (
            <Link href={pageHref(page + 1)} className="text-primary">
              {t('next')}
            </Link>
          )}
        </nav>
      )}
    </>
  );
}
