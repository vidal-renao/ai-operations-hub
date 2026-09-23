'use client';

import { useEffect, useState } from 'react';
import { msg } from '@/lib/i18n-client';

export function AuthCallbackClient({ messages }: { messages: Record<string, unknown> }) {
  const [error, setError] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.hash.replace(/^#/, ''));
    const refreshToken = params.get('refresh_token');
    const search = new URLSearchParams(window.location.search);
    const requested = search.get('next') ?? '/';
    const next = requested.startsWith('/') && !requested.startsWith('//') ? requested : '/';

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
        <h1 className="text-h2 font-bold text-ink">{error ? msg(messages, 'error') : msg(messages, 'verifying')}</h1>
        <p className="mt-2 text-hub-slate-600">{error ? msg(messages, 'error_body') : msg(messages, 'verifying_body')}</p>
      </div>
    </main>
  );
}
