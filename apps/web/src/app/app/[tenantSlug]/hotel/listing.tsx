import { hasPermission } from '@hub/core';
import { getTranslations } from '@/lib/i18n';
import { HotelRecordList } from '@/components/hotel/record-list';
import type { HotelListItem } from '@/components/hotel/record-list';
import { crmPageQuery, parseCrmPage, parseCrmQuery } from '../crm/data';
import { getHotelCaller } from './data';

export interface HotelListProps {
  params: Promise<{ tenantSlug: string }>;
  searchParams: Promise<{ q?: string | string[]; page?: string | string[] }>;
}

export async function HotelListing({
  kind,
  params,
  searchParams,
}: HotelListProps & { kind: 'guests' | 'rooms' | 'reservations' }) {
  const { tenantSlug } = await params;
  const { session, caller } = await getHotelCaller(tenantSlug);
  const search = await searchParams;
  const query = parseCrmQuery(search.q);
  const page = parseCrmPage(search.page);
  const input = {
    tenantSlug: session.tenantSlug,
    ...(query ? { query } : {}),
    limit: 21,
    offset: page * 20,
  };
  const t = await getTranslations('hotel');
  let items: HotelListItem[];
  let hasNext: boolean;
  if (kind === 'guests') {
    const rows = await crmPageQuery(() => caller.guests.list(input));
    hasNext = rows.length > 20;
    items = rows
      .slice(0, 20)
      .map((row) => ({ id: row.id, title: row.contactName, detail: row.preferences }));
  } else if (kind === 'rooms') {
    const rows = await crmPageQuery(() => caller.rooms.list(input));
    hasNext = rows.length > 20;
    items = rows
      .slice(0, 20)
      .map((row) => ({ id: row.id, title: row.label, detail: row.roomType }));
  } else {
    const rows = await crmPageQuery(() => caller.reservations.list(input));
    hasNext = rows.length > 20;
    items = rows.slice(0, 20).map((row) => ({
      id: row.id,
      title: row.title,
      detail: t(`status.${row.status}`),
      checkIn: row.checkIn,
      checkOut: row.checkOut,
    }));
  }
  return (
    <div className="p-6 max-w-5xl">
      <HotelRecordList
        kind={kind}
        tenantSlug={session.tenantSlug}
        items={items}
        query={query}
        page={page}
        hasNext={hasNext}
        canManage={hasPermission(session.permissions, 'crm.record.manage')}
        t={t}
      />
    </div>
  );
}
