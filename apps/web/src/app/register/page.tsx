import Link from 'next/link';
import { getTranslations } from '@/lib/i18n';
import { signUpAction } from '../auth/actions';

export default async function RegisterPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const t = await getTranslations('auth');
  const { error } = await searchParams;
  return (
    <main className="flex min-h-screen items-center justify-center bg-surface px-4">
      <section className="w-full max-w-sm rounded-xl border border-hub-slate-200 bg-white p-8 shadow-sm">
        <p className="text-small text-hub-slate-600">{t('title')}</p>
        <h1 className="mt-1 text-h2 font-bold text-ink">{t('register')}</h1>
        {error && <p role="alert" className="mt-4 text-body">{t(error === 'configuration' ? 'configuration_error' : 'registration_error')}</p>}
        <form action={signUpAction} className="mt-6 space-y-4">
          <label className="block font-medium text-ink">{t('email')}
            <input name="email" type="email" autoComplete="email" required className="mt-1 block w-full rounded-lg border border-hub-slate-300 px-3 py-2 focus:outline-primary" />
          </label>
          <label className="block font-medium text-ink">{t('password')}
            <input name="password" type="password" autoComplete="new-password" required className="mt-1 block w-full rounded-lg border border-hub-slate-300 px-3 py-2 focus:outline-primary" />
          </label>
          <button className="w-full rounded-lg bg-primary px-4 py-2 font-medium text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary">{t('register')}</button>
        </form>
        <Link href="/login" className="mt-5 inline-block text-primary underline">{t('login_link')}</Link>
      </section>
    </main>
  );
}
