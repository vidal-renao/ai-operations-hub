'use client';

import { useEffect, useState } from 'react';
import en from '../../../../../messages/en.json';
import es from '../../../../../messages/es.json';
import { msg } from '@/lib/i18n-client';

type Locale = 'en' | 'es';

const CATALOG: Record<Locale, Record<string, unknown>> = { en: en.crm, es: es.crm };

/**
 * Localized error boundary for the CRM section. The shared app boundary stays untouched.
 * The error message is never shown (it may carry internal details): only localized text and a
 * retry action. The locale mirrors the server rule (Accept-Language -> navigator language); it
 * starts as `en` so server and first client render agree, then switches after mount.
 */
export default function CrmError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}): React.ReactElement {
  const [locale, setLocale] = useState<Locale>('en');

  useEffect(() => {
    setLocale(navigator.language.toLowerCase().startsWith('es') ? 'es' : 'en');
  }, []);

  useEffect(() => {
    // Only the digest is logged (it maps to the server log line); never the message or stack.
    console.error(JSON.stringify({ level: 'error', src: 'web-boundary', msg: 'crm segment error', digest: error.digest }));
  }, [error.digest]);

  const t = (k: string): string => msg(CATALOG[locale], k);

  return (
    <div className="p-6 max-w-2xl">
      <div className="rounded-lg border border-hub-slate-200 bg-white shadow-card p-8">
        <h1 className="text-h2 font-bold text-ink">{t('error.title')}</h1>
        <p className="text-hub-slate-600 mt-3">{t('error.body')}</p>
        <button
          type="button"
          onClick={reset}
          className="mt-6 rounded-md bg-primary px-5 py-2.5 text-white text-body font-semibold hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-1"
        >
          {t('error.retry')}
        </button>
      </div>
    </div>
  );
}
