/** Locale-aware display helpers for CRM values (spec 0010 FR-CRM-06 AC2). Pure. */

export type CrmLocale = 'en' | 'es';

export function formatMoney(amount: string, currency: string, locale: CrmLocale): string {
  const n = Number(amount);
  try {
    return new Intl.NumberFormat(locale, { style: 'currency', currency }).format(n);
  } catch {
    return `${n.toFixed(2)} ${currency}`;
  }
}

/** `YYYY-MM-DD` (a calendar date, not an instant): format in UTC so the day never shifts. */
export function formatDate(isoDate: string, locale: CrmLocale): string {
  return new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' })
    .format(new Date(`${isoDate}T00:00:00Z`));
}

const CLOSED_STAGES: readonly string[] = ['won', 'lost'];

function toCents(amount: string): bigint {
  const [whole = '0', frac = ''] = amount.split('.');
  return BigInt(whole) * 100n + BigInt(frac.padEnd(2, '0').slice(0, 2));
}

function fromCents(cents: bigint): string {
  const s = cents.toString().padStart(3, '0');
  return `${s.slice(0, -2)}.${s.slice(-2)}`;
}

/** Sum of open (not won/lost) deals per currency, exact (BigInt cents), no conversion. */
export function sumOpenDealsByCurrency(
  deals: readonly { amount: string; currency: string; stage: string }[],
): { currency: string; amount: string }[] {
  const totals = new Map<string, bigint>();
  for (const d of deals) {
    if (CLOSED_STAGES.includes(d.stage)) continue;
    totals.set(d.currency, (totals.get(d.currency) ?? 0n) + toCents(d.amount));
  }
  return [...totals.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([currency, cents]) => ({ currency, amount: fromCents(cents) }));
}

/** Substitutes `{name}` placeholders in a message template. */
export function fill(template: string, vars: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m));
}
