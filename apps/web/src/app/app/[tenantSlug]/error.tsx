'use client';

import { useEffect } from 'react';
import { useParams } from 'next/navigation';

const COPY = {
  en: { eyebrow: 'Something went wrong', title: 'This view couldn’t load', body: 'A server error interrupted this screen. Your data is safe — you can retry, or head back to the dashboard. If it keeps happening, share the trace id with support.', retry: 'Try again', back: 'Back to dashboard' },
  es: { eyebrow: 'Algo ha salido mal', title: 'No se pudo cargar esta vista', body: 'Un error del servidor interrumpió esta pantalla. Tus datos están a salvo: puedes volver a intentarlo o regresar al panel. Si persiste, comparte el identificador de seguimiento con soporte.', retry: 'Volver a intentar', back: 'Volver al panel' },
  de: { eyebrow: 'Etwas ist schiefgelaufen', title: 'Diese Ansicht konnte nicht geladen werden', body: 'Ein Serverfehler hat diese Ansicht unterbrochen. Ihre Daten sind sicher — versuchen Sie es erneut oder kehren Sie zur Übersicht zurück. Teilen Sie bei wiederholtem Auftreten die Trace-ID mit dem Support.', retry: 'Erneut versuchen', back: 'Zurück zur Übersicht' },
} as const;

/**
 * Recoverable error boundary for the authenticated app (FR-HARD-02 / NFR-HARD-02).
 * The root layout still applies, so tokens and fonts are available. Next.js logs the server error
 * with `error.digest`; we show that same id so a support ticket maps to a log line, and never leak
 * a stack trace to the tenant. `reset()` re-renders the failed segment.
 */
export default function AppError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const params = useParams<{ tenantSlug: string }>();
  const dashboardHref = `/app/${params.tenantSlug}/dashboard`;
  const documentLocale = typeof document === 'undefined' ? 'en' : document.documentElement.lang;
  const copy = COPY[documentLocale === 'es' || documentLocale === 'de' ? documentLocale : 'en'];

  useEffect(() => {
    // Client-side breadcrumb; the authoritative server log is emitted by Next with the same digest.
    console.error(JSON.stringify({ level: 'error', src: 'web-boundary', msg: 'app segment error', digest: error.digest }));
  }, [error.digest]);

  return (
    <div className="p-6 max-w-2xl">
      <div className="rounded-lg border border-hub-slate-200 bg-white shadow-card p-8">
        <p className="text-small uppercase tracking-wide text-warning font-semibold">{copy.eyebrow}</p>
        <h1 className="text-h2 font-bold text-ink mt-1">{copy.title}</h1>
        <p className="text-hub-slate-600 mt-3">
          {copy.body}
        </p>
        {error.digest && (
          <p className="mt-4 font-mono text-small text-hub-slate-600 tabular">trace: {error.digest}</p>
        )}
        <div className="mt-6 flex items-center gap-4">
          <button
            onClick={reset}
            className="rounded-md bg-primary px-5 py-2.5 text-white text-body font-semibold hover:opacity-90"
          >
            {copy.retry}
          </button>
          <a href={dashboardHref} className="text-primary hover:underline text-body">
            {copy.back}
          </a>
        </div>
      </div>
    </div>
  );
}
