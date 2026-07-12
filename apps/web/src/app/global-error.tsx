'use client';

/**
 * Last-resort error boundary (FR-HARD-02). Renders only when the root layout itself throws, so it
 * must provide its own <html>/<body> and cannot rely on globals.css or the font variables — hence
 * the inline brand colours. Next.js logs the underlying error server-side with `error.digest`; we
 * surface the same id for support correlation. Never shows a stack trace.
 */
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="en">
      <body
        style={{
          margin: 0,
          minHeight: '100vh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          background: '#F4F5F7',
          color: '#0B0E14',
          fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif',
        }}
      >
        <div style={{ maxWidth: 460, padding: 32, textAlign: 'center' }}>
          <p style={{ fontSize: 12.5, letterSpacing: '0.06em', textTransform: 'uppercase', color: '#9AA1B2', fontWeight: 600 }}>
            Unexpected error
          </p>
          <h1 style={{ fontSize: 24, fontWeight: 700, margin: '8px 0 0' }}>Something went wrong</h1>
          <p style={{ color: '#5A6072', marginTop: 12, lineHeight: 1.5 }}>
            The console hit an error it couldn’t recover from. Our team can trace it with the id below.
          </p>
          {error.digest && (
            <p style={{ marginTop: 16, fontFamily: 'ui-monospace, monospace', fontSize: 13, color: '#5A6072' }}>
              trace: {error.digest}
            </p>
          )}
          <button
            onClick={reset}
            style={{
              marginTop: 24,
              padding: '10px 20px',
              background: '#0E7C66',
              color: '#fff',
              border: 'none',
              borderRadius: 10,
              fontSize: 14,
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            Try again
          </button>
        </div>
      </body>
    </html>
  );
}
