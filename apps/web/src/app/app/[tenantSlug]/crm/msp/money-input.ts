import { currencyMinorDigits, parseMinorUnits } from '@/lib/msp-money';

/** Convert a human-entered decimal to exact minor units without floating-point arithmetic. */
export function amountToMinor(value: string, currency: string): string {
  const digits = currencyMinorDigits(currency);
  if (value.length > 25) throw new RangeError('Decimal input exceeds precision');
  const match = /^(0|[1-9][0-9]*)(?:[.,]([0-9]+))?$/.exec(value.trim());
  if (!match) throw new RangeError('Invalid decimal amount');
  const fraction = match[2] ?? '';
  if (fraction.length > digits)
    throw new RangeError('Amount has more fractional digits than the currency supports');
  const minor =
    BigInt(match[1]!) * 10n ** BigInt(digits) + BigInt(fraction.padEnd(digits, '0') || '0');
  return parseMinorUnits(minor.toString()).toString();
}

export function minorToAmount(value: string, currency: string): string {
  const digits = currencyMinorDigits(currency);
  const minor = parseMinorUnits(value);
  const scale = 10n ** BigInt(digits);
  const integer = (minor / scale).toString();
  return digits === 0 ? integer : `${integer}.${(minor % scale).toString().padStart(digits, '0')}`;
}

export function formatMspMoney(value: string, currency: string): string {
  return `${currency} ${minorToAmount(value, currency)}`;
}
