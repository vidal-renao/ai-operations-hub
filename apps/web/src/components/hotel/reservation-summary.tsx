import { formatMspMoney } from '@/app/app/[tenantSlug]/crm/msp/money-input';
import type { HotelReservation } from './types';

export function ReservationSummary({
  record,
  guestName,
  roomName,
  companyName,
  agencyName,
  t,
}: {
  record: HotelReservation;
  guestName: string;
  roomName: string;
  companyName: string;
  agencyName: string;
  t: (key: string) => string;
}) {
  const fields = [
    { label: t('reservations.guest'), value: guestName },
    { label: t('reservations.status'), value: t(`status.${record.status}`) },
    { label: t('reservations.check_in'), value: record.checkIn },
    { label: t('reservations.check_out'), value: record.checkOut },
    { label: t('reservations.requested_type'), value: record.requestedRoomType },
    { label: t('reservations.room'), value: roomName },
    { label: t('reservations.company'), value: companyName },
    { label: t('reservations.agency'), value: agencyName },
    { label: t('preferences'), value: record.preferences },
    { label: t('reservations.quote_notes'), value: record.quoteNotes },
    { label: t('notes'), value: record.notes },
  ];
  return (
    <div className="space-y-6">
      <dl className="grid gap-5 sm:grid-cols-2">
        {fields.map((field) => (
          <div key={field.label}>
            <dt className="text-small text-hub-slate-600 mb-1">{field.label}</dt>
            <dd className="whitespace-pre-wrap break-words">{field.value || '—'}</dd>
          </div>
        ))}
      </dl>
      <section className="rounded-lg border border-hub-slate-200 p-4">
        <h2 className="text-h3 font-semibold mb-3">{t('quote.title')}</h2>
        {record.currency && record.totalMinor !== null ? (
          <dl className="grid gap-3 sm:grid-cols-2">
            <div>
              <dt className="text-small text-hub-slate-600 mb-1">{t('quote.mode')}</dt>
              <dd>{t(`quote.${record.pricingMode}`)}</dd>
            </div>
            <div>
              <dt className="text-small text-hub-slate-600 mb-1">{t('quote.total')}</dt>
              <dd className="font-semibold">
                {formatMspMoney(record.totalMinor, record.currency)}
              </dd>
            </div>
            {record.pricingMode === 'nightly' && record.nightlyRateMinor !== null && (
              <div>
                <dt className="text-small text-hub-slate-600 mb-1">{t('quote.nightly_rate')}</dt>
                <dd>{formatMspMoney(record.nightlyRateMinor, record.currency)}</dd>
              </div>
            )}
          </dl>
        ) : (
          <p className="text-hub-slate-600">{t('quote.not_set')}</p>
        )}
      </section>
    </div>
  );
}
