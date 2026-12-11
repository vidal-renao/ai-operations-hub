import 'server-only';
import { z } from 'zod';
import { getHotelSettings, getOrganizationBySlug, hotelDateIsValid, listAvailableHotelRooms, withTenant } from '@hub/db';
import { calculateHotelQuote, hotelNights } from '@/lib/hotel-money';

export const hotelSlugInput = z.string().min(1).max(120).regex(/^[a-z0-9-]+$/);
export const webDates = z.object({
  checkIn: z.string().refine(hotelDateIsValid),
  checkOut: z.string().refine(hotelDateIsValid),
});

export function bookingToday(): string {
  return new Date().toISOString().slice(0, 10);
}

export function validBookingStay({ checkIn, checkOut }: z.infer<typeof webDates>): boolean {
  return checkIn >= bookingToday() && checkOut > checkIn && hotelNights(checkIn, checkOut) <= 30;
}

export async function findBookingHotel(slug: string) {
  if (!hotelSlugInput.safeParse(slug).success) return null;
  const org = await getOrganizationBySlug(slug);
  return org?.status === 'active' && org.activeModules.includes('hotel') && org.activeModules.includes('crm')
    ? { id: org.id, name: org.name }
    : null;
}

export async function getPublicHotelAvailability(tenantId: string, dates: z.infer<typeof webDates> | null) {
  return withTenant(tenantId, async (db) => {
    const settings = await getHotelSettings(db, tenantId);
    const config = settings?.publicBooking;
    if (!settings || !config || config.currency !== settings.currency) return null;
    if (!dates) return [];
    const rooms = await listAvailableHotelRooms(
      db, tenantId, dates.checkIn, dates.checkOut, settings.pendingBlocksRoom, config.rates.map((rate) => rate.roomType),
    );
    const available = new Set(rooms.map((room) => room.roomType));
    return config.rates.filter((rate) => available.has(rate.roomType)).map((rate) => ({
      roomType: rate.roomType,
      quote: calculateHotelQuote({ ...dates, currency: config.currency, pricingMode: 'nightly', nightlyRateMinor: rate.nightlyRateMinor }),
    }));
  });
}
