'use client';

import { useRef, useState } from 'react';
import { msg } from '@/lib/i18n-client';
import { validateQuotePricing } from '@/lib/msp-money';
import {
  amountToMinor,
  formatMspMoney,
  minorToAmount,
} from '@/app/app/[tenantSlug]/crm/msp/money-input';

export interface QuoteLineData {
  description: string;
  quantity: string;
  unitPriceMinor: string;
}

interface Props {
  currency: string;
  initialMode?: 'manual' | 'lines';
  initialTotalMinor?: string;
  initialLines?: QuoteLineData[];
  messages: Record<string, unknown>;
}
const inputClass =
  'w-full rounded-md border border-hub-slate-300 bg-white px-3 py-2 text-body text-ink focus:outline-none focus:ring-2 focus:ring-primary/50';

export function QuotePricingFields({
  currency,
  initialMode,
  initialTotalMinor = '0',
  initialLines = [],
  messages,
}: Props) {
  const t = (key: string) => msg(messages, key);
  const [mode, setMode] = useState<'manual' | 'lines' | ''>(initialMode ?? '');
  const [manual, setManual] = useState(
    initialMode === 'manual' ? minorToAmount(initialTotalMinor, currency) : '',
  );
  const [lines, setLines] = useState(
    initialLines.length
      ? initialLines.map((line, index) => ({
          key: index,
          description: line.description,
          quantity: line.quantity,
          unitPrice: minorToAmount(line.unitPriceMinor, currency),
        }))
      : [{ key: 0, description: '', quantity: '', unitPrice: '' }],
  );
  const nextKey = useRef(lines.length);

  function updateLine(key: number, field: 'description' | 'quantity' | 'unitPrice', value: string) {
    setLines((current) =>
      current.map((line) => (line.key === key ? { ...line, [field]: value } : line)),
    );
  }
  let preview: string | null = null;
  try {
    if (mode === 'manual' && manual !== '') {
      preview = formatMspMoney(amountToMinor(manual, currency), currency);
    }
    if (
      mode === 'lines' &&
      lines.every((line) => line.description.trim() && line.quantity && line.unitPrice)
    ) {
      const priced = validateQuotePricing(
        'lines',
        lines.map((line) => ({
          description: line.description,
          quantity: line.quantity.replace(',', '.'),
          unitPriceMinor: amountToMinor(line.unitPrice, currency),
        })),
        undefined,
      );
      preview = formatMspMoney(priced.totalMinor, currency);
    }
  } catch {
    preview = null;
  }

  return (
    <fieldset className="rounded-lg border border-hub-slate-200 p-4 space-y-4">
      <legend className="text-subhead font-semibold px-1">
        {t('pricing.title')} · {currency}
      </legend>
      <div>
        <label htmlFor="msp-pricing-mode" className="block text-small font-medium mb-1">
          {t('pricing.mode')}
        </label>
        <select
          id="msp-pricing-mode"
          name="pricingMode"
          required
          value={mode}
          onChange={(event) => setMode(event.target.value as 'manual' | 'lines' | '')}
          className={inputClass}
        >
          <option value="">{t('pricing.choose_mode')}</option>
          <option value="manual">{t('pricing.manual')}</option>
          <option value="lines">{t('pricing.lines')}</option>
        </select>
      </div>
      <p className="text-small text-hub-slate-600">{t('pricing.decimal_help')}</p>
      {mode === 'manual' && (
        <div>
          <label htmlFor="msp-manual-amount" className="block text-small font-medium mb-1">
            {t('pricing.manual_amount')} · {currency}
          </label>
          <input
            id="msp-manual-amount"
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
      {mode === 'lines' && (
        <>
          <p className="text-small text-hub-slate-600">{t('pricing.quantity_help')}</p>
          {lines.map((line) => (
            <div key={line.key} className="space-y-3 border-b border-hub-slate-200 pb-4">
              <div>
                <label
                  htmlFor={`msp-description-${line.key}`}
                  className="block text-small font-medium mb-1"
                >
                  {t('pricing.description')}
                </label>
                <input
                  id={`msp-description-${line.key}`}
                  name="description"
                  required
                  maxLength={1000}
                  value={line.description}
                  onChange={(event) => updateLine(line.key, 'description', event.target.value)}
                  className={inputClass}
                />
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor={`msp-quantity-${line.key}`}
                    className="block text-small font-medium mb-1"
                  >
                    {t('pricing.quantity')}
                  </label>
                  <input
                    id={`msp-quantity-${line.key}`}
                    name="quantity"
                    inputMode="decimal"
                    required
                    maxLength={20}
                    value={line.quantity}
                    onChange={(event) => updateLine(line.key, 'quantity', event.target.value)}
                    className={inputClass}
                  />
                </div>
                <div>
                  <label
                    htmlFor={`msp-unit-price-${line.key}`}
                    className="block text-small font-medium mb-1"
                  >
                    {t('pricing.unit_price')} · {currency}
                  </label>
                  <input
                    id={`msp-unit-price-${line.key}`}
                    name="unitPrice"
                    inputMode="decimal"
                    required
                    maxLength={25}
                    value={line.unitPrice}
                    onChange={(event) => updateLine(line.key, 'unitPrice', event.target.value)}
                    className={inputClass}
                  />
                </div>
              </div>
              <button
                type="button"
                disabled={lines.length === 1}
                onClick={() =>
                  setLines((current) => current.filter((item) => item.key !== line.key))
                }
                aria-label={`${t('pricing.remove')} ${line.description}`}
                className="text-small text-primary disabled:opacity-40"
              >
                {t('pricing.remove')}
              </button>
            </div>
          ))}
          <button
            type="button"
            disabled={lines.length >= 100}
            onClick={() => {
              const key = nextKey.current++;
              setLines((current) => [
                ...current,
                { key, description: '', quantity: '', unitPrice: '' },
              ]);
            }}
            className="rounded-md border border-hub-slate-300 px-3 py-2 text-small disabled:opacity-40"
          >
            {t('pricing.add')}
          </button>
        </>
      )}
      {preview !== null && (
        <p role="status" className="font-semibold">
          {t('pricing.total')} {preview}
        </p>
      )}
    </fieldset>
  );
}
