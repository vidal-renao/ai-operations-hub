import Link from 'next/link';
import { getMessages, getTranslations } from '@/lib/i18n';
import { GuestForm, RoomForm } from '@/components/hotel/profile-forms';
import { ReservationForm } from '@/components/hotel/reservation-form';
import { HotelError } from '@/components/hotel/error';
import { crmPageQuery } from '../crm/data';
import { getHotelCaller } from './data';
import { saveGuestAction, saveRoomAction, saveReservationAction, submitReservationAction } from './actions';

export interface HotelNewProps {
  params: Promise<{ tenantSlug: string }>;
  searchParams: Promise<{ error?: string }>;
}

export async function HotelNewRecord({
  kind,
  params,
  searchParams,
}: HotelNewProps & { kind: 'guests' | 'rooms' | 'reservations' }) {
  const { tenantSlug } = await params;
  const { session, caller, crm } = await getHotelCaller(tenantSlug, 'crm.record.manage');
  const settings = await crmPageQuery(() =>
    caller.settings.get({ tenantSlug: session.tenantSlug }),
  );
  const t = await getTranslations('hotel');
  let form;
  if (kind === 'guests') {
    const contacts = await crmPageQuery(() =>
      crm.contacts.options({ tenantSlug: session.tenantSlug }),
    );
    form = (
      <GuestForm
        tenantSlug={session.tenantSlug}
        contacts={contacts}
        action={saveGuestAction}
        t={t}
      />
    );
  } else if (kind === 'rooms') {
    form = <RoomForm tenantSlug={session.tenantSlug} action={saveRoomAction} t={t} />;
  } else {
    const [guests, rooms, accounts] = await crmPageQuery(() =>
      Promise.all([
        caller.guests.options({ tenantSlug: session.tenantSlug }),
        caller.rooms.options({ tenantSlug: session.tenantSlug }),
        crm.accounts.options({ tenantSlug: session.tenantSlug }),
      ]),
    );
    form = (
      <ReservationForm
        tenantSlug={session.tenantSlug}
        options={{ guests, rooms, accounts }}
        hasPolicy={settings !== null}
        action={saveReservationAction}
        submitAction={submitReservationAction}
        messages={await getMessages('hotel')}
      />
    );
  }
  return (
    <div className="p-6 max-w-4xl">
      <Link href={`/app/${session.tenantSlug}/hotel/${kind}`} className="text-primary text-small">
        {t('back')}
      </Link>
      <h1 className="text-h2 font-bold text-ink my-6">{t(`${kind}.new`)}</h1>
      <HotelError error={(await searchParams).error} t={t} />
      {form}
    </div>
  );
}
