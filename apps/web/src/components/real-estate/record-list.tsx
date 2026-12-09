import Link from 'next/link';
import { RealEstateNavigation } from './navigation';
import type { RealEstateSection } from './navigation';

export const REAL_ESTATE_PAGE_SIZE = 20;

export interface RealEstateListItem {
  id: string;
  title: string;
  detail?: string | null;
  status?: string | null;
}

export function RealEstateRecordList({ tenantSlug, section, items, query, page, hasNext, canManage, t }: {
  tenantSlug: string;
  section: RealEstateSection;
  items: readonly RealEstateListItem[];
  query: string;
  page: number;
  hasNext: boolean;
  canManage: boolean;
  t: (key: string) => string;
}) {
  const base = `/app/${tenantSlug}/real-estate/${section}`;
  const pageUrl = (nextPage: number) => {
    const params = new URLSearchParams();
    if (query) params.set('q', query);
    if (nextPage) params.set('page', String(nextPage));
    const search = params.toString();
    return search ? `${base}?${search}` : base;
  };
  const newKey: Record<RealEstateSection, string> = {
    properties: 'newProperty', prospects: 'newInterest', visits: 'newVisit',
    offers: 'newOffer', operations: 'newOperation',
  };
  return (
    <>
      <header className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-h2 font-bold text-ink">{t(section)}</h1>
        {canManage && <Link href={`${base}/new`} className="rounded-md bg-primary px-4 py-2 font-semibold text-white">{t(newKey[section])}</Link>}
      </header>
      <RealEstateNavigation tenantSlug={tenantSlug} current={section} t={t} />
      <form method="get" className="mb-6 flex max-w-2xl flex-wrap items-end gap-3">
        <div className="min-w-48 flex-1">
          <label htmlFor="real-estate-search" className="mb-1 block text-small">{t('search')}</label>
          <input id="real-estate-search" name="q" type="search" maxLength={320} defaultValue={query}
            className="w-full rounded-md border border-hub-slate-300 px-3 py-2 focus:outline-none focus:ring-2 focus:ring-primary/50" />
        </div>
        <button type="submit" className="rounded-md border border-hub-slate-300 px-4 py-2 font-medium">{t('search')}</button>
      </form>
      {items.length === 0 ? <p className="py-12 text-hub-slate-600">{t('empty')}</p> : (
        <ul className="divide-y divide-hub-slate-200 rounded-lg border border-hub-slate-200 bg-white">
          {items.map((item) => <li key={item.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
            <div>
              <Link href={`${base}/${item.id}`} className="font-medium text-primary hover:underline">{item.title}</Link>
              {item.detail && <p className="text-small text-hub-slate-600">{item.detail}</p>}
            </div>
            {item.status && <span className="text-small text-hub-slate-600">{item.status}</span>}
          </li>)}
        </ul>
      )}
      {(page > 0 || hasNext) && <nav aria-label={t('pagination')} className="mt-5 flex justify-between text-small">
        {page > 0 ? <Link href={pageUrl(page - 1)} className="text-primary hover:underline">{t('previous')}</Link> : <span />}
        {hasNext && <Link href={pageUrl(page + 1)} className="text-primary hover:underline">{t('next')}</Link>}
      </nav>}
    </>
  );
}
