import Link from 'next/link';
import { formatMspMoney } from '@/app/app/[tenantSlug]/crm/msp/money-input';
import { QuotePricingFields } from './quote-pricing';
import type { QuoteLineData } from './quote-pricing';

export interface MspQuote {
  id: string;
  accountId: string;
  title: string;
  notes: string | null;
  currency: string;
  status: 'draft' | 'sent' | 'accepted' | 'rejected';
  pricingMode: 'manual' | 'lines';
  totalMinor: string;
}
export interface MspQuoteLine extends QuoteLineData {
  lineTotalMinor: string;
}
const inputClass =
  'w-full rounded-md border border-hub-slate-300 bg-white px-3 py-2 text-body text-ink focus:outline-none focus:ring-2 focus:ring-primary/50';

export function QuoteForm({
  tenantSlug,
  currency,
  record,
  accounts = [],
  action,
  t,
  messages,
}: {
  tenantSlug: string;
  currency: string;
  record?: MspQuote;
  accounts?: { id: string; name: string }[];
  action: (formData: FormData) => Promise<void>;
  t: (key: string) => string;
  messages: Record<string, unknown>;
}) {
  return (
    <form action={action} className="space-y-4 max-w-2xl">
      <input type="hidden" name="tenantSlug" value={tenantSlug} />
      <input type="hidden" name="id" value={record?.id ?? ''} />
      {!record && <input type="hidden" name="currency" value={currency} />}
      <div>
        <label htmlFor="msp-title" className="block text-small font-medium mb-1">
          {t('fields.title')}
        </label>
        <input
          id="msp-title"
          name="title"
          required
          maxLength={255}
          defaultValue={record?.title ?? ''}
          className={inputClass}
        />
      </div>
      {!record && (
        <div>
          <label htmlFor="msp-account" className="block text-small font-medium mb-1">
            {t('fields.account')}
          </label>
          <select id="msp-account" name="accountId" required defaultValue="" className={inputClass}>
            <option value="">{t('msp.choose_account')}</option>
            {accounts.map((account) => (
              <option key={account.id} value={account.id}>
                {account.name}
              </option>
            ))}
          </select>
        </div>
      )}
      <div>
        <label htmlFor="msp-notes" className="block text-small font-medium mb-1">
          {t('fields.notes')}
        </label>
        <textarea
          id="msp-notes"
          name="notes"
          rows={5}
          maxLength={10_000}
          defaultValue={record?.notes ?? ''}
          className={inputClass}
        />
      </div>
      {!record && <QuotePricingFields key={currency} currency={currency} messages={messages} />}
      <div className="flex gap-4 items-center">
        <button type="submit" className="rounded-md bg-primary px-4 py-2 text-white font-semibold">
          {t('save')}
        </button>
        <Link
          href={`/app/${tenantSlug}/crm/msp/quotes`}
          className="text-primary text-small hover:underline"
        >
          {t('cancel')}
        </Link>
      </div>
    </form>
  );
}

export function QuoteSummary({
  record,
  lines,
  accountName,
  t,
}: {
  record: MspQuote;
  lines: MspQuoteLine[];
  accountName: string;
  t: (key: string) => string;
}) {
  return (
    <div className="space-y-5">
      <dl className="grid gap-4 sm:grid-cols-2">
        <div>
          <dt className="text-small text-hub-slate-600 mb-1">{t('fields.account')}</dt>
          <dd>{accountName}</dd>
        </div>
        <div>
          <dt className="text-small text-hub-slate-600 mb-1">{t('fields.status')}</dt>
          <dd>{t(`msp.status.${record.status}`)}</dd>
        </div>
        <div>
          <dt className="text-small text-hub-slate-600 mb-1">{t('msp.pricing.mode')}</dt>
          <dd>{t(`msp.pricing.${record.pricingMode}`)}</dd>
        </div>
        <div>
          <dt className="text-small text-hub-slate-600 mb-1">{t('msp.pricing.total')}</dt>
          <dd className="font-semibold">{formatMspMoney(record.totalMinor, record.currency)}</dd>
        </div>
      </dl>
      {record.pricingMode === 'lines' && (
        <div className="overflow-x-auto rounded-lg border border-hub-slate-200">
          <table className="w-full text-left text-body">
            <thead className="bg-hub-slate-100 text-small">
              <tr>
                <th scope="col" className="p-3">
                  {t('msp.pricing.description')}
                </th>
                <th scope="col" className="p-3">
                  {t('msp.pricing.quantity')}
                </th>
                <th scope="col" className="p-3">
                  {t('msp.pricing.unit_price')}
                </th>
                <th scope="col" className="p-3">
                  {t('msp.pricing.total')}
                </th>
              </tr>
            </thead>
            <tbody>
              {lines.map((line, index) => (
                <tr key={index} className="border-t border-hub-slate-200">
                  <td className="p-3">{line.description}</td>
                  <td className="p-3">{line.quantity}</td>
                  <td className="p-3">{formatMspMoney(line.unitPriceMinor, record.currency)}</td>
                  <td className="p-3">{formatMspMoney(line.lineTotalMinor, record.currency)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
