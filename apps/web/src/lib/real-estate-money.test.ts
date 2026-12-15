import { describe, expect, it } from 'vitest';
import { majorToMinor, minorToMajor } from './real-estate-money';

describe('exact property amounts', () => {
  it('parses dot or comma decimals without losing cents', () => {
    expect(majorToMinor('120000.35', 'EUR')).toBe('12000035');
    expect(majorToMinor('120000,35', 'EUR')).toBe('12000035');
    expect(minorToMajor('12000035', 'EUR')).toBe('120000.35');
  });

  it('supports zero and three fraction digit currencies', () => {
    expect(majorToMinor('125', 'JPY')).toBe('125');
    expect(majorToMinor('125.125', 'KWD')).toBe('125125');
    expect(minorToMajor('125125', 'KWD')).toBe('125.125');
  });

  it('keeps amounts beyond JavaScript safe integer range exact', () => {
    expect(majorToMinor('9007199254740993.01', 'EUR')).toBe('900719925474099301');
    expect(minorToMajor('900719925474099301', 'EUR')).toBe('9007199254740993.01');
  });

  it.each(['1.234', '1,234.00', '-1', '1e3', ''])('rejects malformed EUR amount %s', (amount) => {
    expect(() => majorToMinor(amount, 'EUR')).toThrow(RangeError);
  });
});
