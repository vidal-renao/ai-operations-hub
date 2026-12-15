import { hotelDateIsValid } from '@hub/db';
import type { HotelQuoteSnapshot } from '@hub/db';
import { currencyMinorDigits, parseMinorUnits } from './msp-money';

export function hotelNights(checkIn: string, checkOut: string): number {
  if (!hotelDateIsValid(checkIn) || !hotelDateIsValid(checkOut) || checkOut <= checkIn) {
    throw new RangeError('Nightly quote requires valid arrival and departure dates');
  }
  const difference = BigInt(Date.parse(`${checkOut}T00:00:00Z`)) - BigInt(Date.parse(`${checkIn}T00:00:00Z`));
  return Number(difference / 86_400_000n);
}

export interface HotelQuoteInput {
  pricingMode: 'manual' | 'nightly';
  currency: string;
  nightlyRateMinor?: string;
  manualTotalMinor?: string;
  checkIn?: string | null;
  checkOut?: string | null;
}

export function calculateHotelQuote(input: HotelQuoteInput): HotelQuoteSnapshot {
  currencyMinorDigits(input.currency);
  if (input.pricingMode === 'manual') {
    if (input.manualTotalMinor === undefined || input.nightlyRateMinor !== undefined) {
      throw new RangeError('Manual quote requires only an explicit total');
    }
    return { pricingMode: 'manual', currency: input.currency, nightlyRateMinor: null, totalMinor: parseMinorUnits(input.manualTotalMinor).toString() };
  }
  if (input.nightlyRateMinor === undefined || input.manualTotalMinor !== undefined || !input.checkIn || !input.checkOut) {
    throw new RangeError('Nightly quote requires a rate and arrival/departure dates');
  }
  const rate = parseMinorUnits(input.nightlyRateMinor);
  const total = rate * BigInt(hotelNights(input.checkIn, input.checkOut));
  return { pricingMode: 'nightly', currency: input.currency, nightlyRateMinor: rate.toString(), totalMinor: parseMinorUnits(total.toString()).toString() };
}
