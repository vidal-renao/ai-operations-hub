/** Exact monetary arithmetic. Values sent to SQL are decimal strings of minor units. */
const MAX_MINOR = 10n ** 20n - 1n;
const SUPPORTED_CURRENCIES = new Set(Intl.supportedValuesOf('currency'));

export function currencyMinorDigits(currency: string): number {
  if (!SUPPORTED_CURRENCIES.has(currency)) {
    throw new RangeError('Unsupported currency or unknown minor unit scale');
  }
  const digits = new Intl.NumberFormat('en', { style: 'currency', currency }).resolvedOptions().maximumFractionDigits;
  if (digits === undefined) throw new RangeError('Unknown currency minor unit scale');
  return digits;
}

export function parseMinorUnits(value: string): bigint {
  if (!/^(0|[1-9][0-9]{0,19})$/.test(value)) throw new RangeError('Invalid minor-unit amount');
  const amount = BigInt(value);
  if (amount > MAX_MINOR) throw new RangeError('Minor-unit amount exceeds database precision');
  return amount;
}

export interface PriceLineInput {
  description: string;
  quantity: string;
  unitPriceMinor: string;
}

export interface CalculatedPriceLine extends PriceLineInput {
  position: number;
  lineTotalMinor: string;
}

/** Quantity permits four fractional digits. Totals that need rounding are rejected. */
export function calculateQuoteLines(lines: readonly PriceLineInput[]): { totalMinor: string; lines: CalculatedPriceLine[] } {
  if (lines.length === 0 || lines.length > 100) throw new RangeError('Line quote requires 1 to 100 lines');
  let total = 0n;
  const calculated = lines.map((line, position) => {
    if (!/^(?:0|[1-9][0-9]{0,13})(?:\.[0-9]{1,4})?$/.test(line.quantity)) {
      throw new RangeError('Invalid line quantity');
    }
    const [integerPart, fractionPart = ''] = line.quantity.split('.');
    const scaledQuantity = BigInt(integerPart!) * 10_000n + BigInt(fractionPart.padEnd(4, '0') || '0');
    if (scaledQuantity <= 0n) throw new RangeError('Line quantity must be positive');
    const product = scaledQuantity * parseMinorUnits(line.unitPriceMinor);
    if (product % 10_000n !== 0n) throw new RangeError('Line total requires an unapproved rounding rule');
    const lineTotal = product / 10_000n;
    if (lineTotal > MAX_MINOR) throw new RangeError('Line total exceeds database precision');
    total += lineTotal;
    if (total > MAX_MINOR) throw new RangeError('Quote total exceeds database precision');
    return { ...line, position, lineTotalMinor: lineTotal.toString() };
  });
  return { totalMinor: total.toString(), lines: calculated };
}

export function validateQuotePricing(mode: 'lines' | 'manual', lines: readonly PriceLineInput[], manualTotalMinor: string | undefined): {
  totalMinor: string;
  lines: CalculatedPriceLine[];
} {
  if (mode === 'lines') {
    if (manualTotalMinor !== undefined) throw new RangeError('Manual amount cannot accompany quote lines');
    return calculateQuoteLines(lines);
  }
  if (lines.length !== 0 || manualTotalMinor === undefined) throw new RangeError('Manual quote requires only a manual amount');
  return { totalMinor: parseMinorUnits(manualTotalMinor).toString(), lines: [] };
}
