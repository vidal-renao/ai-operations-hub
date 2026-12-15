'use client';

import { useState } from 'react';
import { msg } from '@/lib/i18n-client';
import { minorToAmount } from '@/app/app/[tenantSlug]/crm/msp/money-input';
import type { HotelReservation } from './types';

export function HotelQuoteFields({
  record,
  currency,
  messages,
}: {
  record: HotelReservation;
  currency: string;
  messages: Record<string, unknown>;
}) {
  const t = (key: string) => msg(messages, key);
  const sameCurrency = record.currency === currency;
  const [mode, setMode] = useState<'manual' | 'nightly' | ''>(record.pricingMode ?? '');
  const [manual, setManual] = useState(
    sameCurrency && record.pricingMode === 'manual' && record.totalMinor !== null
      ? minorToAmount(record.totalMinor, currency)
      : '',
  );
  const [nightly, setNightly] = useState(
    sameCurrency && record.nightlyRateMinor !== null
      ? minorToAmount(record.nightlyRateMinor, currency)
      : '',
  );
  const hasDates = record.checkIn !== null && record.checkOut !== null;
  const inputClass =
    'w-full rounded-md border border-hub-slate-300 bg-white px-3 py-2 text-body text-ink focus:outline-none focus:ring-2 focus:ring-primary/50';
  return (
    <fieldset className="space-y-4 rounded-lg border border-hub-slate-200 p-4">
      <legend className="text-subhead font-semibold px-1">
        {t('quote.title')} · {currency}
      </legend>
      <input type="hidden" name="currency" value={currency} />
      {record.currency && !sameCurrency && (
        <p className="text-body text-hub-slate-600">{t('quote.currency_changed')}</p>
      )}
      <div>
        <label htmlFor="hotel-pricing-mode" className="block text-small font-medium mb-1">
          {t('quote.mode')}
        </label>
        <select
          id="hotel-pricing-mode"
          name="pricingMode"
          required
          value={mode}
          onChange={(event) => setMode(event.target.value as 'manual' | 'nightly' | '')}
          className={inputClass}
        >
          <option value="">{t('quote.choose_mode')}</option>
          <option value="manual">{t('quote.manual')}</option>
          <option value="nightly" disabled={!hasDates}>
            {t('quote.nightly')}
          </option>
        </select>
      </div>
      {!hasDates && <p className="text-small text-hub-slate-600">{t('quote.dates_required')}</p>}
      <p className="text-small text-hub-slate-600">{t('quote.decimal_help')}</p>
      {mode === 'manual' && (
        <div>
          <label htmlFor="hotel-manual-amount" className="block text-small font-medium mb-1">
            {t('quote.manual_total')} · {currency}
          </label>
          <input
            id="hotel-manual-amount"
            name="manualAmount"
            inputMode="decimal"
            required
            maxLength={25}
            value={manual}
            onChange={(event) => setManual(event.target.value)}
            className={inputClass}
          />
        </div>
      )}
      {mode === 'nightly' && (
        <div>
          <label htmlFor="hotel-nightly-rate" className="block text-small font-medium mb-1">
            {t('quote.nightly_rate')} · {currency}
          </label>
          <input
            id="hotel-nightly-rate"
            name="nightlyRate"
            inputMode="decimal"
            required
            maxLength={25}
            value={nightly}
            onChange={(event) => setNightly(event.target.value)}
            className={inputClass}
          />
        </div>
      )}
    </fieldset>
  );
}
