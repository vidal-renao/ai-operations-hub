import { currencyMinorDigits, parseMinorUnits } from './msp-money';

/** Accept a plain amount in major units and return an exact minor-unit string. */
export function majorToMinor(value: string, currency: string): string {
  const normalized = value.trim();
  const match = /^(\d+)(?:[.,](\d+))?$/.exec(normalized);
  if (!match) throw new RangeError('Invalid monetary amount');
  const digits = currencyMinorDigits(currency);
  const fraction = match[2] ?? '';
  if (fraction.length > digits) throw new RangeError('Too many decimal places');
  const scale = 10n ** BigInt(digits);
  const minor = (BigInt(match[1]!) * scale + BigInt(fraction.padEnd(digits, '0') || '0')).toString();
  return parseMinorUnits(minor).toString();
}

/** Render a stored minor-unit string exactly, without a Number conversion. */
export function minorToMajor(minor: string, currency: string): string {
  const digits = currencyMinorDigits(currency);
  const scale = 10n ** BigInt(digits);
  const value = parseMinorUnits(minor);
  if (digits === 0) return value.toString();
  return `${value / scale}.${(value % scale).toString().padStart(digits, '0')}`;
}
