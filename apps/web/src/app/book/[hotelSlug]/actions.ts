'use server';

import { createHash } from 'node:crypto';
import { isIP } from 'node:net';
import { headers } from 'next/headers';
import { z } from 'zod';
import {
  audit, createCrmContact, createHotelGuest, createHotelReservation, getHotelSettingsForUpdate,
  getHotelWebBooking, getHotelWebBookingVolume, listAvailableHotelRooms, withTenant,
} from '@hub/db';
import { calculateHotelQuote } from '@/lib/hotel-money';
import { findBookingHotel, validBookingStay, webDates } from './availability';

const booking = webDates.extend({
  key: z.string().uuid(),
  roomType: z.string().trim().min(1).max(255),
  currency: z.string().regex(/^[A-Z]{3}$/),
  totalMinor: z.string().regex(/^[0-9]{1,20}$/),
  firstName: z.string().trim().min(1).max(80),
  lastName: z.string().trim().min(1).max(80),
  email: z.string().trim().email().max(254),
});

export type BookingResult =
  | { status: 'idle' | 'invalid' | 'unavailable' | 'price_changed' | 'rate_limited' | 'failed' }
  | { status: 'confirmed'; reference: string; totalMinor: string; currency: string };

export async function bookHotelStay(slug: string, _previous: BookingResult, formData: FormData): Promise<BookingResult> {
  const input = booking.safeParse(Object.fromEntries(formData));
  if (!input.success || !validBookingStay(input.data)) return { status: 'invalid' };
  const values = input.data;
  const org = await findBookingHotel(slug);
  if (!org) return { status: 'unavailable' };

  // Vercel sets this header itself. The local development runner uses a single bucket.
  const ip = (await headers()).get('x-vercel-forwarded-for')?.trim() ?? '';
  if (process.env.VERCEL === '1' && !isIP(ip)) return { status: 'failed' };
  const source = createHash('sha256').update(org.id).update(isIP(ip) ? ip : 'local').digest('hex');

  try {
    return await withTenant(org.id, async (db): Promise<BookingResult> => {
      // Same settings row the reception trigger locks, so checks and allocation serialize.
      const settings = await getHotelSettingsForUpdate(db, org.id);
      if (!settings) return { status: 'unavailable' };
      const existing = await getHotelWebBooking(db, org.id, values.key);
      if (existing) {
        return existing.status === 'confirmed' && existing.checkIn === values.checkIn && existing.checkOut === values.checkOut
          && existing.requestedRoomType === values.roomType && existing.currency === values.currency && existing.totalMinor === values.totalMinor
          ? { status: 'confirmed', reference: existing.id, totalMinor: existing.totalMinor, currency: existing.currency }
          : { status: 'unavailable' };
      }
      const config = settings.publicBooking;
      if (!config || config.currency !== settings.currency) return { status: 'unavailable' };
      const rate = config.rates.find((entry) => entry.roomType === values.roomType);
      if (!rate) return { status: 'unavailable' };
      const quote = calculateHotelQuote({ ...values, currency: config.currency, pricingMode: 'nightly', nightlyRateMinor: rate.nightlyRateMinor });
      if (values.currency !== quote.currency || values.totalMinor !== quote.totalMinor) return { status: 'price_changed' };
      const volume = await getHotelWebBookingVolume(db, org.id, source);
      if (volume.source >= 5 || volume.hotel >= 60) return { status: 'rate_limited' };
      const [room] = await listAvailableHotelRooms(
        db, org.id, values.checkIn, values.checkOut, settings.pendingBlocksRoom, [values.roomType], true,
      );
      if (!room) return { status: 'unavailable' };

      // Each web submission gets its own guest profile. It cannot attach to an existing
      // profile using an email address that the visitor has not verified.
      const contact = await createCrmContact(db, org.id, {
        firstName: values.firstName, lastName: values.lastName, email: values.email,
      });
      const guest = await createHotelGuest(db, org.id, { contactId: contact.id });
      const reservation = await createHotelReservation(db, org.id, {
        guestId: guest.id, title: `${values.firstName} ${values.lastName}`, status: 'confirmed',
        roomId: room.id, requestedRoomType: room.roomType, checkIn: values.checkIn, checkOut: values.checkOut,
      }, { key: values.key, quote });
      await audit(db, { tenantId: org.id, action: 'crm.contact.create', entityType: 'crm_contact', entityId: contact.id });
      await audit(db, { tenantId: org.id, action: 'hotel.guest.create', entityType: 'hotel_guest', entityId: guest.id });
      await audit(db, {
        tenantId: org.id, action: 'hotel.reservation.web_book', entityType: 'hotel_reservation', entityId: reservation.id,
        payload: { source },
      });
      return { status: 'confirmed', reference: reservation.id, totalMinor: quote.totalMinor, currency: quote.currency };
    });
  } catch (error) {
    const cause = error && typeof error === 'object' && 'cause' in error ? error.cause : error;
    const code = cause && typeof cause === 'object' && 'code' in cause ? cause.code : null;
    if (code === '23P01' || code === '40001' || code === '40P01') return { status: 'unavailable' };
    console.error(JSON.stringify({ event: 'hotel.web_booking.failed', code: typeof code === 'string' ? code : null }));
    return { status: 'failed' };
  }
}
