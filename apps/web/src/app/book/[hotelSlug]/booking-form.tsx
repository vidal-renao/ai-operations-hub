'use client';

import { useActionState } from 'react';
import { msg } from '@/lib/i18n-client';
import { bookHotelStay } from './actions';
import type { BookingResult } from './actions';

interface BookingFormProps {
  slug: string;
  refreshUrl: string;
  fields: Record<string, string>;
  total: string;
  messages: Record<string, unknown>;
}

export function BookingForm({ slug, refreshUrl, fields, total, messages }: BookingFormProps) {
  const [result, submit, pending] = useActionState<BookingResult, FormData>(bookHotelStay.bind(null, slug), { status: 'idle' });
  const t = (key: string) => msg(messages, key);
  if (result.status === 'confirmed') {
    return (
      <section aria-live="polite" className="rounded-lg border border-primary/30 bg-white p-6 shadow-card">
        <h2 className="text-h3 font-bold text-ink">{t('confirmed')}</h2>
        <p className="mt-2">{fields.roomType} · {fields.checkIn} → {fields.checkOut}</p>
        <p className="mt-2 font-semibold">{t('total')} · {total}</p>
        <p className="mt-4 text-small text-hub-slate-600">{t('reference')}</p>
        <p className="break-all font-mono text-small">{result.reference}</p>
      </section>
    );
  }

  const stale = result.status === 'unavailable' || result.status === 'price_changed';
  return (
    <form action={submit} className="rounded-lg border border-hub-slate-200 bg-white p-6 shadow-card">
      {Object.entries(fields).map(([name, value]) => <input key={name} name={name} value={value} type="hidden" />)}
      <h2 className="text-h3 font-bold text-ink">{t('details')}</h2>
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <label className="text-small font-medium">
          {t('first_name')}
          <input className="mt-1 w-full rounded-md border border-hub-slate-300 p-2" name="firstName" autoComplete="given-name" maxLength={80} required />
        </label>
        <label className="text-small font-medium">
          {t('last_name')}
          <input className="mt-1 w-full rounded-md border border-hub-slate-300 p-2" name="lastName" autoComplete="family-name" maxLength={80} required />
        </label>
        <label className="text-small font-medium sm:col-span-2">
          {t('email')}
          <input className="mt-1 w-full rounded-md border border-hub-slate-300 p-2" name="email" type="email" autoComplete="email" maxLength={254} required />
        </label>
      </div>
      <p className="mt-5 font-semibold">{t('total')} · {total}</p>
      <p className="mt-1 text-small text-hub-slate-600">{t('payment')}</p>
      {result.status !== 'idle' && <p role="alert" className="mt-4 text-small font-semibold">{t(result.status)}</p>}
      {stale ? (
        <a href={refreshUrl} className="mt-4 inline-block font-semibold text-primary underline">{t('alternatives')}</a>
      ) : (
        <button type="submit" disabled={pending} className="mt-5 rounded-md bg-primary px-5 py-3 font-semibold text-white disabled:opacity-60">
          {pending ? t('confirming') : t('confirm')}
        </button>
      )}
    </form>
  );
}
