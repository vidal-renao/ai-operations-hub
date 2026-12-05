import { describe, it, expect } from 'vitest';
import { formatMoney, formatDate, sumOpenDealsByCurrency, fill } from './format.js';

describe('formatMoney (FR-CRM-06 AC2)', () => {
  it('formats with the deal currency and the locale', () => {
    const en = formatMoney('1234567.8', 'CHF', 'en');
    const es = formatMoney('1234567.8', 'CHF', 'es');
    expect(en).toContain('1,234,567.80');
    expect(en).toContain('CHF');
    expect(es).toContain('1.234.567,80');
    expect(es).toContain('CHF');
  });

  it('falls back to a plain string for an unusable currency code', () => {
    expect(formatMoney('10', 'EURO!', 'en')).toBe('10.00 EURO!');
  });
});

describe('formatDate', () => {
  it('does not shift the calendar day (UTC date-only)', () => {
    expect(formatDate('2026-03-05', 'en')).toContain('5');
    expect(formatDate('2026-03-05', 'en')).toContain('2026');
    expect(formatDate('2026-12-31', 'es')).toContain('31');
  });
});

describe('sumOpenDealsByCurrency (FR-CRM-04 AC2)', () => {
  const d = (amount: string, currency: string, stage: string) => ({ amount, currency, stage });

  it('sums per currency without float error, excluding won and lost', () => {
    expect(sumOpenDealsByCurrency([
      d('10.10', 'CHF', 'lead'), d('0.20', 'CHF', 'proposal'),
      d('5', 'EUR', 'negotiation'), d('999', 'CHF', 'won'), d('1', 'EUR', 'lost'),
    ])).toEqual([{ currency: 'CHF', amount: '10.30' }, { currency: 'EUR', amount: '5.00' }]);
  });

  it('is exact at the numeric(14,2) upper bound', () => {
    expect(sumOpenDealsByCurrency([d('999999999999.99', 'USD', 'lead'), d('999999999999.99', 'USD', 'lead')]))
      .toEqual([{ currency: 'USD', amount: '1999999999999.98' }]);
  });

  it('is empty when nothing is open', () => {
    expect(sumOpenDealsByCurrency([])).toEqual([]);
    expect(sumOpenDealsByCurrency([d('1', 'CHF', 'won')])).toEqual([]);
  });
});

describe('fill', () => {
  it('substitutes known placeholders and leaves unknown ones', () => {
    expect(fill('Page {page} of {pages} {x}', { page: 2, pages: 5 })).toBe('Page 2 of 5 {x}');
  });
});
