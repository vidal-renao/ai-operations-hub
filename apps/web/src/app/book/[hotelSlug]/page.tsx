import { randomUUID } from 'node:crypto';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getMessages, getTranslations } from '@/lib/i18n';
import { minorToMajor } from '@/lib/real-estate-money';
import { BookingForm } from './booking-form';
import { bookingToday, findBookingHotel, getPublicHotelAvailability, validBookingStay, webDates } from './availability';

export const metadata = { robots: { index: false } };
export const dynamic = 'force-dynamic';

interface Props {
  params: Promise<{ hotelSlug: string }>;
  searchParams: Promise<{ checkIn?: string; checkOut?: string; roomType?: string }>;
}

export default async function HotelBookingPage({ params, searchParams }: Props) {
  const { hotelSlug } = await params;
  const query = await searchParams;
  const hotel = await findBookingHotel(hotelSlug);
  if (!hotel) notFound();
  const parsed = webDates.safeParse(query);
  const dates = parsed.success && validBookingStay(parsed.data) ? parsed.data : null;
  const offers = await getPublicHotelAvailability(hotel.id, dates);
  if (!offers) notFound();
  const t = await getTranslations('hotel.web');
  const messages = await getMessages('hotel.web');
  const base = `/book/${hotelSlug}`;
  const selected = offers.find((offer) => offer.roomType === query.roomType);
  const hasSearch = query.checkIn !== undefined || query.checkOut !== undefined;
  const refreshUrl = dates ? `${base}?${new URLSearchParams(dates)}` : base;

  return (
    <main className="mx-auto max-w-4xl px-5 py-12 sm:px-8 sm:py-16">
      <header className="mb-8">
        <p className="mb-2 text-small font-semibold text-primary">{hotel.name}</p>
        <h1 className="text-display font-bold text-ink">{t('title')}</h1>
      </header>
      <form action={base} method="get" className="grid items-end gap-4 rounded-lg border border-hub-slate-200 bg-white p-5 shadow-card sm:grid-cols-[1fr_1fr_auto]">
        <label className="text-small font-medium">
          {t('arrival')}
          <input name="checkIn" type="date" required min={bookingToday()} defaultValue={dates?.checkIn} className="mt-1 block w-full rounded-md border border-hub-slate-300 p-2" />
        </label>
        <label className="text-small font-medium">
          {t('departure')}
          <input name="checkOut" type="date" required min={bookingToday()} defaultValue={dates?.checkOut} className="mt-1 block w-full rounded-md border border-hub-slate-300 p-2" />
        </label>
        <button className="rounded-md bg-primary px-5 py-2 font-semibold text-white">{t('search')}</button>
      </form>
      {hasSearch && !dates && <p role="alert" className="mt-4">{t('invalid_dates')}</p>}
      {dates && (
        <section className="mt-8" aria-labelledby="available-room-types">
          <h2 id="available-room-types" className="mb-3 text-h3 font-bold text-ink">{t('available')}</h2>
          {offers.length === 0 ? <p>{t('no_rooms')}</p> : (
            <ul className="grid gap-3 sm:grid-cols-2">
              {offers.map(({ roomType, quote }) => (
                <li key={roomType} className="rounded-lg border border-hub-slate-200 bg-white p-5 shadow-card">
                  <h3 className="font-semibold text-ink">{roomType}</h3>
                  <p className="mt-2 font-semibold">{quote.currency} {minorToMajor(quote.totalMinor, quote.currency)} <span className="text-small font-normal text-hub-slate-600">{t('stay_total')}</span></p>
                  <Link
                    href={`${base}?${new URLSearchParams({ ...dates, roomType })}#guest-details`}
                    aria-current={selected?.roomType === roomType ? 'true' : undefined}
                    className="mt-3 inline-block font-semibold text-primary underline"
                  >{selected?.roomType === roomType ? t('selected') : t('select')}<span className="sr-only"> {roomType}</span></Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
      {dates && selected && (
        <div id="guest-details" className="mt-6">
          <BookingForm
            key={JSON.stringify([dates, selected])}
            slug={hotelSlug}
            refreshUrl={refreshUrl}
            total={`${selected.quote.currency} ${minorToMajor(selected.quote.totalMinor, selected.quote.currency)}`}
            fields={{ ...dates, roomType: selected.roomType, key: randomUUID(), currency: selected.quote.currency, totalMinor: selected.quote.totalMinor }}
            messages={messages}
          />
        </div>
      )}
    </main>
  );
}
