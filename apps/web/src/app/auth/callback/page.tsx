'use client';

import { useEffect, useState } from 'react';

export default function AuthCallbackPage() {
  const [error, setError] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.hash.replace(/^#/, ''));
    const refreshToken = params.get('refresh_token');
    const search = new URLSearchParams(window.location.search);
    const requested = search.get('next') ?? '/';
    const next = requested.startsWith('/') && !requested.startsWith('//') ? requested : '/';

    // Remove credentials from the visible URL immediately.
    window.history.replaceState(null, '', window.location.pathname + window.location.search);

    if (!refreshToken) {
      setError(true);
      return;
    }

    void fetch('/api/auth/session', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken }),
      credentials: 'same-origin',
    }).then((response) => {
      if (!response.ok) {
        setError(true);
        return;
      }
      window.location.replace(next);
    }).catch(() => setError(true));
  }, []);

  return (
    <main className="min-h-screen bg-surface flex items-center justify-center p-6">
      <div className="w-full max-w-md rounded-xl border border-hub-slate-200 bg-white p-7 shadow-card">
        <h1 className="text-h2 font-bold text-ink">{error ? 'Sign-in link could not be verified' : 'Verifying your account'}</h1>
        <p className="mt-2 text-hub-slate-600">
          {error ? 'Request a new link and try again.' : 'This takes only a moment.'}
        </p>
      </div>
    </main>
  );
}
