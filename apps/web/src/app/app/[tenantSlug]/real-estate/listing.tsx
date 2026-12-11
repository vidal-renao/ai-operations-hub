import { hasPermission } from '@hub/core';
import { getTranslations } from '@/lib/i18n';
import { crmRouter } from '@/server/routers/crm';
import { RealEstateRecordList, REAL_ESTATE_PAGE_SIZE } from '@/components/real-estate/record-list';
import type { RealEstateListItem } from '@/components/real-estate/record-list';
import type { RealEstateSection } from '@/components/real-estate/navigation';
import { minorToMajor } from '@/lib/real-estate-money';
import { getRealEstateCaller, parseRealEstatePage, parseRealEstateQuery, realEstatePageQuery } from './data';

export interface RealEstateListProps {
  params: Promise<{ tenantSlug: string }>;
  searchParams: Promise<{ q?: string | string[]; page?: string | string[] }>;
}

export async function RealEstateListing({ params, searchParams, section }: RealEstateListProps & { section: RealEstateSection }) {
  const { tenantSlug } = await params;
  const { session, caller } = await getRealEstateCaller(tenantSlug);
  const search = await searchParams;
  const query = parseRealEstateQuery(search.q);
  const page = parseRealEstatePage(search.page);
  const input = { tenantSlug: session.tenantSlug, ...(query ? { query } : {}), limit: REAL_ESTATE_PAGE_SIZE + 1, offset: page * REAL_ESTATE_PAGE_SIZE };
  const t = await getTranslations('realEstate');
  const crm = crmRouter.createCaller({ actorId: session.actorId, tenantSlug: session.tenantSlug, userPermissions: session.permissions });
  let items: RealEstateListItem[];
  let hasNext: boolean;
  if (section === 'properties') {
    const rows = await realEstatePageQuery(() => caller.properties.list(input));
    hasNext = rows.length > REAL_ESTATE_PAGE_SIZE;
    items = rows.slice(0, REAL_ESTATE_PAGE_SIZE).map((row) => ({
      id: row.id, title: row.title, detail: row.address,
      status: row.priceMinor && row.currency ? `${minorToMajor(row.priceMinor, row.currency)} ${row.currency}` : null,
    }));
  } else if (section === 'prospects') {
    const [rows, contacts] = await realEstatePageQuery(() => Promise.all([
      caller.prospects.list(input), crm.contacts.options({ tenantSlug: session.tenantSlug }),
    ]));
    const names = new Map(contacts.map((item) => [item.id, item.name]));
    hasNext = rows.length > REAL_ESTATE_PAGE_SIZE;
    items = rows.slice(0, REAL_ESTATE_PAGE_SIZE).map((row) => ({
      id: row.id, title: names.get(row.contactId) ?? row.contactId,
      detail: row.location, status: row.budgetMaxMinor && row.currency ? `${t('budgetMax')}: ${minorToMajor(row.budgetMaxMinor, row.currency)} ${row.currency}` : null,
    }));
  } else if (section === 'visits') {
    const [rows, properties, contacts] = await realEstatePageQuery(() => Promise.all([
      caller.visits.list(input), caller.properties.options({ tenantSlug: session.tenantSlug }),
      crm.contacts.options({ tenantSlug: session.tenantSlug }),
    ]));
    const propertyNames = new Map(properties.map((item) => [item.id, item.title]));
    const contactNames = new Map(contacts.map((item) => [item.id, item.name]));
    hasNext = rows.length > REAL_ESTATE_PAGE_SIZE;
    items = rows.slice(0, REAL_ESTATE_PAGE_SIZE).map((row) => ({
      id: row.id, title: propertyNames.get(row.propertyId) ?? row.propertyId,
      detail: contactNames.get(row.contactId) ?? row.contactId,
      status: `${row.startsAt.replace('T', ' ').slice(0, 16)} UTC`,
    }));
  } else if (section === 'offers') {
    const [rows, properties] = await realEstatePageQuery(() => Promise.all([
      caller.offers.list(input), caller.properties.options({ tenantSlug: session.tenantSlug }),
    ]));
    const propertyNames = new Map(properties.map((item) => [item.id, item.title]));
    hasNext = rows.length > REAL_ESTATE_PAGE_SIZE;
    items = rows.slice(0, REAL_ESTATE_PAGE_SIZE).map((row) => ({
      id: row.id, title: propertyNames.get(row.propertyId) ?? row.propertyId,
      detail: `${minorToMajor(row.amountMinor, row.currency)} ${row.currency}`,
      status: t(`offer${row.status[0]!.toUpperCase()}${row.status.slice(1)}`),
    }));
  } else {
    const [rows, properties] = await realEstatePageQuery(() => Promise.all([
      caller.operations.list(input), caller.properties.options({ tenantSlug: session.tenantSlug }),
    ]));
    const propertyNames = new Map(properties.map((item) => [item.id, item.title]));
    hasNext = rows.length > REAL_ESTATE_PAGE_SIZE;
    items = rows.slice(0, REAL_ESTATE_PAGE_SIZE).map((row) => ({
      id: row.id, title: propertyNames.get(row.propertyId) ?? row.propertyId,
      status: t(`operation${row.status[0]!.toUpperCase()}${row.status.slice(1)}`),
    }));
  }
  return <div className="max-w-5xl p-6"><RealEstateRecordList section={section} tenantSlug={session.tenantSlug}
    items={items} query={query} page={page} hasNext={hasNext}
    canManage={hasPermission(session.permissions, 'crm.record.manage')} t={t} /></div>;
}
