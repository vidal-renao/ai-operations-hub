import Link from 'next/link';
import type { HotelOptions, HotelReservation } from './types';

const inputClass =
  'w-full rounded-md border border-hub-slate-300 bg-white px-3 py-2 text-body text-ink focus:outline-none focus:ring-2 focus:ring-primary/50';

export function ReservationForm({
  tenantSlug,
  record,
  options,
  hasPolicy,
  action,
  t,
}: {
  tenantSlug: string;
  record?: HotelReservation;
  options: HotelOptions;
  hasPolicy: boolean;
  action: (formData: FormData) => Promise<void>;
  t: (key: string) => string;
}) {
  return (
    <form action={action} className="space-y-4 max-w-3xl">
      <input type="hidden" name="tenantSlug" value={tenantSlug} />
      <input type="hidden" name="id" value={record?.id ?? ''} />
      <div>
        <label htmlFor="hotel-title" className="block text-small font-medium mb-1">
          {t('reservations.name')}
        </label>
        <input
          id="hotel-title"
          name="title"
          required
          maxLength={255}
          defaultValue={record?.title ?? ''}
          className={inputClass}
        />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="hotel-guest" className="block text-small font-medium mb-1">
            {t('reservations.guest')}
          </label>
          <select
            id="hotel-guest"
            name="guestId"
            required
            defaultValue={record?.guestId ?? ''}
            className={inputClass}
          >
            <option value="">{t('choose_guest')}</option>
            {options.guests.map((guest) => (
              <option key={guest.id} value={guest.id}>
                {guest.contactName}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="hotel-status" className="block text-small font-medium mb-1">
            {t('reservations.status')}
          </label>
          <select
            id="hotel-status"
            name="status"
            required
            defaultValue={record?.status ?? ''}
            className={inputClass}
          >
            <option value="">{t('choose_status')}</option>
            {(['request', 'pending', 'confirmed', 'cancelled'] as const).map((status) => (
              <option key={status} value={status}>
                {t(`status.${status}`)}
              </option>
            ))}
          </select>
        </div>
      </div>
      <p className="text-small text-hub-slate-600">{t('reservations.date_help')}</p>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="hotel-check-in" className="block text-small font-medium mb-1">
            {t('reservations.check_in')}
          </label>
          <input
            id="hotel-check-in"
            name="checkIn"
            type="date"
            defaultValue={record?.checkIn ?? ''}
            className={inputClass}
          />
        </div>
        <div>
          <label htmlFor="hotel-check-out" className="block text-small font-medium mb-1">
            {t('reservations.check_out')}
          </label>
          <input
            id="hotel-check-out"
            name="checkOut"
            type="date"
            defaultValue={record?.checkOut ?? ''}
            className={inputClass}
          />
        </div>
      </div>
      {record?.pricingMode === 'nightly' && (
        <p className="text-small text-hub-slate-600">{t('reservations.nightly_dates_help')}</p>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="hotel-requested-type" className="block text-small font-medium mb-1">
            {t('reservations.requested_type')}
          </label>
          <input
            id="hotel-requested-type"
            name="requestedRoomType"
            maxLength={255}
            defaultValue={record?.requestedRoomType ?? ''}
            className={inputClass}
          />
        </div>
        <div>
          <label htmlFor="hotel-room" className="block text-small font-medium mb-1">
            {t('reservations.room')}
          </label>
          <select
            id="hotel-room"
            name="roomId"
            disabled={!hasPolicy}
            defaultValue={record?.roomId ?? ''}
            className={inputClass}
          >
            <option value="">{t('no_room')}</option>
            {options.rooms.map((room) => (
              <option key={room.id} value={room.id}>
                {room.label} · {room.roomType}
              </option>
            ))}
          </select>
          {!hasPolicy && (
            <>
              <input type="hidden" name="roomId" value={record?.roomId ?? ''} />
              <Link
                href={`/app/${tenantSlug}/hotel/settings`}
                className="inline-block text-small text-primary mt-2"
              >
                {t('reservations.configure_policy')}
              </Link>
            </>
          )}
        </div>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        {(['companyAccountId', 'agencyAccountId'] as const).map((field) => (
          <div key={field}>
            <label htmlFor={`hotel-${field}`} className="block text-small font-medium mb-1">
              {t(field === 'companyAccountId' ? 'reservations.company' : 'reservations.agency')}
            </label>
            <select
              id={`hotel-${field}`}
              name={field}
              defaultValue={record?.[field] ?? ''}
              className={inputClass}
            >
              <option value="">{t('no_account')}</option>
              {options.accounts.map((account) => (
                <option key={account.id} value={account.id}>
                  {account.name}
                </option>
              ))}
            </select>
          </div>
        ))}
      </div>
      {(['preferences', 'quoteNotes', 'notes'] as const).map((field) => (
        <div key={field}>
          <label htmlFor={`hotel-${field}`} className="block text-small font-medium mb-1">
            {t(field === 'quoteNotes' ? 'reservations.quote_notes' : field)}
          </label>
          <textarea
            id={`hotel-${field}`}
            name={field}
            rows={4}
            maxLength={10_000}
            defaultValue={record?.[field] ?? ''}
            className={inputClass}
          />
        </div>
      ))}
      <div className="flex gap-4 items-center">
        <button type="submit" className="rounded-md bg-primary px-4 py-2 text-white font-semibold">
          {t('save')}
        </button>
        <Link href={`/app/${tenantSlug}/hotel/reservations`} className="text-primary text-small">
          {t('cancel')}
        </Link>
      </div>
    </form>
  );
}
