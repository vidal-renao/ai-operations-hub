import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getSession } from '@/lib/auth';
import { getTranslations } from '@/lib/i18n';

interface Props { searchParams: Promise<{ next?: string; error?: string; password_reset?: string }> }

export default async function LoginPage({ searchParams }: Props) {
  const existing = await getSession();
  if (existing) redirect('/');
  const [query, t] = await Promise.all([searchParams, getTranslations('auth.login')]);
  const next = query.next?.startsWith('/') && !query.next.startsWith('//') ? query.next : '/';

  return <main className="min-h-screen bg-surface flex items-center justify-center px-4 py-10">
    <section className="w-full max-w-md rounded-xl border border-hub-slate-200 bg-white p-7 shadow-card">
      <Link href="/" className="text-small font-mono uppercase tracking-widest text-primary">AI Operations Hub</Link>
      <h1 className="mt-4 text-h2 font-bold text-ink">{t('title')}</h1>
      <p className="mt-1 text-hub-slate-600">{t('subtitle')}</p>
      {query.error ? <p role="alert" className="mt-4 rounded-md bg-hub-slate-100 px-3 py-2 text-body text-ink">{query.error === 'confirmation' ? t('confirmation_error') : t('invalid')}</p> : null}
      {query.password_reset ? <p role="status" className="mt-4 rounded-md bg-primary-bg px-3 py-2 text-body text-ink">{t('reset_ok')}</p> : null}
      <form method="post" action="/api/auth/login" className="mt-6 space-y-4">
        <input type="hidden" name="next" value={next} />
        <label className="block"><span className="font-medium text-ink">{t('email')}</span><input name="email" type="email" autoComplete="email" required className="mt-1 w-full rounded-md border border-hub-slate-300 px-3 py-2.5" /></label>
        <label className="block"><span className="font-medium text-ink">{t('password')}</span><input name="password" type="password" autoComplete="current-password" required className="mt-1 w-full rounded-md border border-hub-slate-300 px-3 py-2.5" /></label>
        <button type="submit" className="w-full rounded-md bg-primary px-4 py-2.5 font-semibold text-white hover:opacity-90">{t('submit')}</button>
      </form>
      <div className="mt-5 flex justify-between gap-4 text-small"><Link href="/register" className="text-primary hover:underline">{t('create')}</Link><Link href="/forgot-password" className="text-primary hover:underline">{t('forgot')}</Link></div>
    </section>
  </main>;
}
