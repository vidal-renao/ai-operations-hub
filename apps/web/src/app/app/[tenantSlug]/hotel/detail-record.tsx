import Link from 'next/link';
import { notFound } from 'next/navigation';
import { z } from 'zod';
import { hasPermission } from '@hub/core';
import { getMessages, getTranslations } from '@/lib/i18n';
import { GuestForm, RoomForm } from '@/components/hotel/profile-forms';
import { ReservationForm } from '@/components/hotel/reservation-form';
import { ReservationSummary } from '@/components/hotel/reservation-summary';
import { HotelQuoteFields } from '@/components/hotel/quote-form';
import { HotelError } from '@/components/hotel/error';
import type { HotelOptions } from '@/components/hotel/types';
import { crmPageQuery } from '../crm/data';
import { getHotelCaller } from './data';
import {
  saveGuestAction,
  saveRoomAction,
  saveReservationAction,
  saveHotelQuoteAction,
  submitReservationAction,
} from './actions';

export interface HotelDetailProps {
  params: Promise<{ tenantSlug: string; id: string }>;
  searchParams: Promise<{ error?: string }>;
}

export async function HotelDetailRecord({
  kind,
  params,
  searchParams,
}: HotelDetailProps & { kind: 'guests' | 'rooms' | 'reservations' }) {
  const { tenantSlug, id } = await params;
  const { session, caller, crm } = await getHotelCaller(tenantSlug);
  if (!z.string().uuid().safeParse(id).success) notFound();
  const canManage = hasPermission(session.permissions, 'crm.record.manage');
  const t = await getTranslations('hotel');
  let title: string;
  let content;
  if (kind === 'guests') {
    const record = await crmPageQuery(() =>
      caller.guests.get({ tenantSlug: session.tenantSlug, id }),
    );
    const contact = await crmPageQuery(() =>
      crm.contacts.get({ tenantSlug: session.tenantSlug, id: record.contactId }),
    );
    title = contact.name;
    if (canManage) {
      const contacts = await crmPageQuery(() =>
        crm.contacts.options({ tenantSlug: session.tenantSlug }),
      );
      content = (
        <GuestForm
          tenantSlug={session.tenantSlug}
          record={record}
          contacts={contacts}
          action={saveGuestAction}
          t={t}
        />
      );
    } else {
      content = (
        <div>
          <h2 className="text-small text-hub-slate-600 mb-1">{t('preferences')}</h2>
          <p className="whitespace-pre-wrap break-words">{record.preferences || '—'}</p>
        </div>
      );
    }
  } else if (kind === 'rooms') {
    const record = await crmPageQuery(() =>
      caller.rooms.get({ tenantSlug: session.tenantSlug, id }),
    );
    title = record.label;
    content = canManage ? (
      <RoomForm tenantSlug={session.tenantSlug} record={record} action={saveRoomAction} t={t} />
    ) : (
      <dl className="grid gap-5">
        <div>
          <dt className="text-small text-hub-slate-600 mb-1">{t('rooms.type')}</dt>
          <dd>{record.roomType}</dd>
        </div>
        <div>
          <dt className="text-small text-hub-slate-600 mb-1">{t('notes')}</dt>
          <dd className="whitespace-pre-wrap break-words">{record.notes || '—'}</dd>
        </div>
      </dl>
    );
  } else {
    const record = await crmPageQuery(() =>
      caller.reservations.get({ tenantSlug: session.tenantSlug, id }),
    );
    title = record.title;
    const settings = await crmPageQuery(() =>
      caller.settings.get({ tenantSlug: session.tenantSlug }),
    );
    let options: HotelOptions = { guests: [], rooms: [], accounts: [] };
    if (canManage) {
      const [guests, rooms, accounts] = await crmPageQuery(() =>
        Promise.all([
          caller.guests.options({ tenantSlug: session.tenantSlug }),
          caller.rooms.options({ tenantSlug: session.tenantSlug }),
          crm.accounts.options({ tenantSlug: session.tenantSlug }),
        ]),
      );
      options = { guests, rooms, accounts };
    }
    let guestName: string;
    if (canManage)
      guestName =
        options.guests.find((guest) => guest.id === record.guestId)?.contactName ??
        t('choose_guest');
    else {
      const guest = await crmPageQuery(() =>
        caller.guests.get({ tenantSlug: session.tenantSlug, id: record.guestId }),
      );
      guestName = (
        await crmPageQuery(() =>
          crm.contacts.get({ tenantSlug: session.tenantSlug, id: guest.contactId }),
        )
      ).name;
    }
    let roomName = t('no_room');
    const roomId = record.roomId;
    if (roomId) {
      const room = canManage
        ? options.rooms.find((item) => item.id === roomId)
        : await crmPageQuery(() =>
            caller.rooms.get({ tenantSlug: session.tenantSlug, id: roomId }),
          );
      roomName = room?.label ?? t('no_room');
    }
    async function accountName(accountId: string | null): Promise<string> {
      if (!accountId) return t('no_account');
      const account = canManage
        ? options.accounts.find((item) => item.id === accountId)
        : await crmPageQuery(() =>
            crm.accounts.get({ tenantSlug: session.tenantSlug, id: accountId }),
          );
      return account?.name ?? t('no_account');
    }
    const [companyName, agencyName] = await Promise.all([
      accountName(record.companyAccountId),
      accountName(record.agencyAccountId),
    ]);
    const messages = await getMessages('hotel');
    content = (
      <div className="space-y-8">
        <ReservationSummary
          record={record}
          guestName={guestName}
          roomName={roomName}
          companyName={companyName}
          agencyName={agencyName}
          t={t}
        />
        {canManage && (
          <>
            <ReservationForm
              tenantSlug={session.tenantSlug}
              record={record}
              options={options}
              hasPolicy={settings !== null}
              action={saveReservationAction}
              submitAction={submitReservationAction}
              messages={messages}
            />
            {settings?.currency ? (
              <form action={saveHotelQuoteAction} className="space-y-4 max-w-2xl">
                <input type="hidden" name="tenantSlug" value={session.tenantSlug} />
                <input type="hidden" name="id" value={record.id} />
                <HotelQuoteFields
                  key={`${record.id}:${record.updatedAt}:${settings.currency}`}
                  record={record}
                  currency={settings.currency}
                  messages={messages}
                />
                <button
                  type="submit"
                  className="rounded-md bg-primary px-4 py-2 text-white font-semibold"
                >
                  {t('quote.save')}
                </button>
              </form>
            ) : (
              <p className="text-body text-hub-slate-600">
                {t('quote.currency_required')}{' '}
                <Link
                  href={`/app/${session.tenantSlug}/hotel/settings`}
                  className="text-primary hover:underline"
                >
                  {t('quote.configure')}
                </Link>
              </p>
            )}
          </>
        )}
      </div>
    );
  }
  return (
    <div className="p-6 max-w-4xl">
      <Link href={`/app/${session.tenantSlug}/hotel/${kind}`} className="text-primary text-small">
        {t('back')}
      </Link>
      <h1 className="text-h2 font-bold text-ink my-6">{title}</h1>
      <HotelError error={(await searchParams).error} t={t} />
      {content}
    </div>
  );
}
