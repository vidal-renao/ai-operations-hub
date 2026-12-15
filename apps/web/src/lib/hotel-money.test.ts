import { describe, expect, it } from 'vitest';
import { calculateHotelQuote, hotelNights } from './hotel-money';

describe('exact hotel quote arithmetic', () => {
  it('counts civil nights across DST changes without hourly duration rules', () => {
    expect(hotelNights('2026-03-28', '2026-03-30')).toBe(2);
    expect(hotelNights('2026-10-24', '2026-10-26')).toBe(2);
  });

  it('multiplies exact minor units without a floating point subtotal', () => {
    expect(calculateHotelQuote({ pricingMode: 'nightly', currency: 'CHF', nightlyRateMinor: '12345', checkIn: '2026-12-01', checkOut: '2026-12-04' }))
      .toEqual({ pricingMode: 'nightly', currency: 'CHF', nightlyRateMinor: '12345', totalMinor: '37035' });
  });

  it('accepts a manual total without dates or an implicit nightly rate', () => {
    expect(calculateHotelQuote({ pricingMode: 'manual', currency: 'EUR', manualTotalMinor: '12345' }))
      .toEqual({ pricingMode: 'manual', currency: 'EUR', nightlyRateMinor: null, totalMinor: '12345' });
  });

  it.each([
    { pricingMode: 'manual' as const, currency: 'CHF', manualTotalMinor: '1.5' },
    { pricingMode: 'manual' as const, currency: 'CHF', manualTotalMinor: '100', nightlyRateMinor: '50' },
    { pricingMode: 'nightly' as const, currency: 'CHF', nightlyRateMinor: '100' },
    { pricingMode: 'nightly' as const, currency: 'CHF', nightlyRateMinor: '100', manualTotalMinor: '300', checkIn: '2026-12-01', checkOut: '2026-12-04' },
    { pricingMode: 'nightly' as const, currency: 'CHF', nightlyRateMinor: '99999999999999999999', checkIn: '2026-12-01', checkOut: '2026-12-04' },
    { pricingMode: 'manual' as const, currency: 'ZZZ', manualTotalMinor: '100' },
  ])('rejects invalid, ambiguous or overflowing quote %j', (input) => {
    expect(() => calculateHotelQuote(input)).toThrow(RangeError);
  });
});
