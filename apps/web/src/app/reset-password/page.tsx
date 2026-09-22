'use client';

import { useEffect, useState } from 'react';

export default function ResetPasswordPage() {
  const [ready, setReady] = useState(false);
  const [sessionError, setSessionError] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.hash.replace(/^#/, ''));
    const refreshToken = params.get('refresh_token');
    window.history.replaceState(null, '', window.location.pathname + window.location.search);

    if (!refreshToken) {
      // A recovery session may already have been established on a previous callback.
      setReady(true);
      return;
    }

    void fetch('/api/auth/session', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken }),
      credentials: 'same-origin',
    }).then((response) => {
      if (response.ok) setReady(true);
      else setSessionError(true);
    }).catch(() => setSessionError(true));
  }, []);

  return (
    <main className="min-h-screen bg-surface flex items-center justify-center px-4 py-10">
      <section className="w-full max-w-md rounded-xl border border-hub-slate-200 bg-white p-7 shadow-card">
        <h1 className="text-h2 font-bold text-ink">Choose a new password</h1>
        {sessionError ? (
          <p role="alert" className="mt-4 text-hub-slate-600">This reset link is invalid or expired. Request a new one.</p>
        ) : !ready ? (
          <p className="mt-4 text-hub-slate-600">Verifying reset link…</p>
        ) : (
          <form method="post" action="/api/auth/password" className="mt-6 space-y-4">
            <label className="block">
              <span className="font-medium text-ink">New password</span>
              <input name="password" type="password" autoComplete="new-password" minLength={12} maxLength={128} required className="mt-1 w-full rounded-md border border-hub-slate-300 px-3 py-2.5" />
            </label>
            <label className="block">
              <span className="font-medium text-ink">Confirm password</span>
              <input name="confirm" type="password" autoComplete="new-password" minLength={12} maxLength={128} required className="mt-1 w-full rounded-md border border-hub-slate-300 px-3 py-2.5" />
            </label>
            <button type="submit" className="w-full rounded-md bg-primary px-4 py-2.5 font-semibold text-white hover:opacity-90">
              Update password
            </button>
          </form>
        )}
      </section>
    </main>
  );
}
