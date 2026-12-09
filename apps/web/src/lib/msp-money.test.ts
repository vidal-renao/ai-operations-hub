import { describe, expect, it } from 'vitest';
import { calculateQuoteLines, currencyMinorDigits, parseMinorUnits, validateQuotePricing } from './msp-money';

describe('exact quote pricing', () => {
  it('uses known ISO currency minor unit scales', () => {
    expect(currencyMinorDigits('EUR')).toBe(2);
    expect(currencyMinorDigits('JPY')).toBe(0);
    expect(currencyMinorDigits('KWD')).toBe(3);
    expect(() => currencyMinorDigits('ABC')).toThrow(RangeError);
  });

  it('calculates fractional quantities with BigInt and no rounding', () => {
    expect(calculateQuoteLines([
      { description: 'Support', quantity: '2.5', unitPriceMinor: '100' },
      { description: 'Parts', quantity: '1', unitPriceMinor: '75' },
    ])).toMatchObject({ totalMinor: '325', lines: [{ lineTotalMinor: '250' }, { lineTotalMinor: '75' }] });
  });

  it('supports JPY integer yen and EUR cents without float conversion', () => {
    expect(currencyMinorDigits('JPY')).toBe(0);
    expect(validateQuotePricing('manual', [], '1234').totalMinor).toBe('1234');
    expect(currencyMinorDigits('EUR')).toBe(2);
    expect(validateQuotePricing('lines', [{ description: 'Service', quantity: '0.5', unitPriceMinor: '2000' }], undefined).totalMinor)
      .toBe('1000');
  });

  it('rejects any multiplication that needs a rounding policy', () => {
    expect(() => calculateQuoteLines([{ description: 'Fraction', quantity: '0.5', unitPriceMinor: '1999' }])).toThrow(/rounding/);
  });

  it('rejects missing, mixed, negative and overprecision amounts', () => {
    for (const value of ['-1', '1.5', '01', '100000000000000000000']) {
      expect(() => parseMinorUnits(value)).toThrow(RangeError);
    }
    expect(() => validateQuotePricing('manual', [], undefined)).toThrow(RangeError);
    expect(() => validateQuotePricing('manual', [{ description: 'x', quantity: '1', unitPriceMinor: '1' }], '1')).toThrow(RangeError);
    expect(() => validateQuotePricing('lines', [], undefined)).toThrow(RangeError);
    expect(() => calculateQuoteLines([{ description: 'x', quantity: '0.00001', unitPriceMinor: '1' }])).toThrow(RangeError);
  });
});
