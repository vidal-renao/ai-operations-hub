import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getSession } from '@/lib/auth';
import { getTranslations } from '@/lib/i18n';
import { getSessionStartPath } from '@/lib/session-start-path';
import { signInAction, signOutAction } from '../auth/actions';

export default async function LoginPage({ searchParams }: {
  searchParams: Promise<{ error?: string; notice?: string }>;
}) {
  const session = await getSession();
  if (session) {
    const startPath = await getSessionStartPath(session);
    if (startPath) redirect(startPath);
  }
  const t = await getTranslations('auth');
  const { error, notice } = await searchParams;
  const errorKey = error === 'configuration' ? 'configuration_error'
    : error === 'callback' ? 'callback_error'
    : error === 'signout' ? 'signout_error'
    : error === 'permissions' ? 'permissions_error' : 'credentials_error';

  if (session) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-surface px-4">
        <section className="w-full max-w-sm rounded-xl border border-hub-slate-200 bg-white p-8 shadow-sm">
          <h1 className="text-h2 font-bold text-ink">{t('access_title')}</h1>
          <p role="alert" className="mt-4 text-body">{t('permissions_error')}</p>
          <form action={signOutAction} className="mt-6">
            <button className="w-full rounded-lg bg-primary px-4 py-2 font-medium text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary">{t('signout')}</button>
          </form>
        </section>
      </main>
    );
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-surface px-4">
      <section className="w-full max-w-sm rounded-xl border border-hub-slate-200 bg-white p-8 shadow-sm">
        <p className="text-small text-hub-slate-600">{t('title')}</p>
        <h1 className="mt-1 text-h2 font-bold text-ink">{t('login')}</h1>
        {error && <p role="alert" className="mt-4 text-body text-hub-slate-600">{t(errorKey)}</p>}
        {notice === 'verify' && <p role="status" className="mt-4 text-body">{t('verify_notice')}</p>}
        <form action={signInAction} className="mt-6 space-y-4">
          <label className="block font-medium text-ink">{t('email')}
            <input name="email" type="email" autoComplete="email" required className="mt-1 block w-full rounded-lg border border-hub-slate-300 px-3 py-2 focus:outline-primary" />
          </label>
          <label className="block font-medium text-ink">{t('password')}
            <input name="password" type="password" autoComplete="current-password" required className="mt-1 block w-full rounded-lg border border-hub-slate-300 px-3 py-2 focus:outline-primary" />
          </label>
          <button className="w-full rounded-lg bg-primary px-4 py-2 font-medium text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary">{t('login')}</button>
        </form>
        <Link href="/register" className="mt-5 inline-block text-primary underline">{t('register_link')}</Link>
      </section>
    </main>
  );
}
