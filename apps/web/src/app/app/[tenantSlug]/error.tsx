'use client';

import { useEffect } from 'react';
import { useParams } from 'next/navigation';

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

  useEffect(() => {
    // Client-side breadcrumb; the authoritative server log is emitted by Next with the same digest.
    console.error(JSON.stringify({ level: 'error', src: 'web-boundary', msg: 'app segment error', digest: error.digest }));
  }, [error.digest]);

  return (
    <div className="p-6 max-w-2xl">
      <div className="rounded-lg border border-hub-slate-200 bg-white shadow-card p-8">
        <p className="text-small uppercase tracking-wide text-warning font-semibold">Something went wrong</p>
        <h1 className="text-h2 font-bold text-ink mt-1">This view couldn’t load</h1>
        <p className="text-hub-slate-600 mt-3">
          A server error interrupted this screen. Your data is safe — you can retry, or head back to the
          dashboard. If it keeps happening, share the trace id with support.
        </p>
        {error.digest && (
          <p className="mt-4 font-mono text-small text-hub-slate-600 tabular">trace: {error.digest}</p>
        )}
        <div className="mt-6 flex items-center gap-4">
          <button
            onClick={reset}
            className="rounded-md bg-primary px-5 py-2.5 text-white text-body font-semibold hover:opacity-90"
          >
            Try again
          </button>
          <a href={dashboardHref} className="text-primary hover:underline text-body">
            Back to dashboard
          </a>
        </div>
      </div>
    </div>
  );
}
