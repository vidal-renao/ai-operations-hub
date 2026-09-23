import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getSession } from '@/lib/auth';
import { getTranslations } from '@/lib/i18n';

interface Props { searchParams: Promise<{ error?: string; check_email?: string }> }

export default async function RegisterPage({ searchParams }: Props) {
  const existing = await getSession();
  if (existing) redirect('/');
  const [query, t] = await Promise.all([searchParams, getTranslations('auth.register')]);

  return <main className="min-h-screen bg-surface flex items-center justify-center px-4 py-10">
    <section className="w-full max-w-md rounded-xl border border-hub-slate-200 bg-white p-7 shadow-card">
      <Link href="/" className="text-small font-mono uppercase tracking-widest text-primary">AI Operations Hub</Link>
      <h1 className="mt-4 text-h2 font-bold text-ink">{t('title')}</h1>
      <p className="mt-1 text-hub-slate-600">{t('subtitle')}</p>
      {query.check_email ? <p role="status" className="mt-4 rounded-md bg-primary-bg px-3 py-2 text-body text-ink">{t('check_email')}</p> : null}
      {query.error ? <p role="alert" className="mt-4 rounded-md bg-hub-slate-100 px-3 py-2 text-body text-ink">{t('error')}</p> : null}
      <form method="post" action="/api/auth/register" className="mt-6 space-y-4">
        <label className="block"><span className="font-medium text-ink">{t('name')}</span><input name="name" autoComplete="name" maxLength={120} className="mt-1 w-full rounded-md border border-hub-slate-300 px-3 py-2.5" /></label>
        <label className="block"><span className="font-medium text-ink">{t('email')}</span><input name="email" type="email" autoComplete="email" required className="mt-1 w-full rounded-md border border-hub-slate-300 px-3 py-2.5" /></label>
        <label className="block"><span className="font-medium text-ink">{t('password')}</span><input name="password" type="password" autoComplete="new-password" minLength={12} maxLength={128} required className="mt-1 w-full rounded-md border border-hub-slate-300 px-3 py-2.5" /><span className="mt-1 block text-small text-hub-slate-500">{t('password_hint')}</span></label>
        <label className="block"><span className="font-medium text-ink">{t('language')}</span><select name="locale" defaultValue="en" className="mt-1 w-full rounded-md border border-hub-slate-300 px-3 py-2.5"><option value="en">English</option><option value="es">Español</option><option value="de">Deutsch</option></select></label>
        <button type="submit" className="w-full rounded-md bg-primary px-4 py-2.5 font-semibold text-white hover:opacity-90">{t('submit')}</button>
      </form>
      <p className="mt-5 text-small text-hub-slate-600">{t('already')} <Link href="/login" className="text-primary hover:underline">{t('sign_in')}</Link></p>
    </section>
  </main>;
}
