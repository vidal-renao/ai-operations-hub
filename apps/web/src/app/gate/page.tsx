import { AppFooter } from '@/components/app-footer';

export const dynamic = 'force-dynamic';

interface GatePageProps {
  searchParams: Promise<{ from?: string; error?: string }>;
}

/**
 * Minimal unlock screen for the demo-mode access gate.
 * Plain server-rendered form → POST /api/gate sets the cookie. No client JS.
 */
export default async function GatePage({ searchParams }: GatePageProps): Promise<React.ReactElement> {
  const { from = '/', error } = await searchParams;

  return (
    <main className="relative flex min-h-screen items-center justify-center bg-surface px-4">
      <div className="w-full max-w-sm rounded-xl border border-hub-slate-200 bg-white p-8 shadow-sm">
        <h1 className="text-h2 font-bold text-hub-slate-900">AI Operations Hub</h1>
        <p className="mt-1 text-hub-slate-600">Restricted environment — enter the access key to continue.</p>

        <form method="post" action="/api/gate" className="mt-6 space-y-4">
          <input type="hidden" name="from" value={from} />
          <div>
            <label htmlFor="key" className="block font-medium text-hub-slate-900">
              Access key
            </label>
            <input
              id="key"
              name="key"
              type="password"
              autoComplete="off"
              autoFocus
              required
              className="mt-1 w-full rounded-lg border border-hub-slate-300 px-3 py-2 text-hub-slate-900 outline-none focus:border-primary focus:ring-2 focus:ring-primary-bg"
            />
          </div>
          {error ? (
            <p role="alert" className="text-hub-slate-600">
              Incorrect key. Try again.
            </p>
          ) : null}
          <button
            type="submit"
            className="w-full rounded-lg bg-primary px-4 py-2 font-medium text-white transition-opacity hover:opacity-90"
          >
            Unlock
          </button>
        </form>
      </div>
      <AppFooter appName="AI Operations Hub" version={`Version ${process.env['NEXT_PUBLIC_APP_VERSION'] ?? '0.0.0'}`} copyright="© VIDAL ECOSYSTEM" className="absolute inset-x-0 bottom-0" />
    </main>
  );
}
