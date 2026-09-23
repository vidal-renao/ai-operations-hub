import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getSession } from '@/lib/auth';
import { getTranslations } from '@/lib/i18n';

export default async function HomePage() {
  const session = await getSession();
  if (session) {
    const first = session.memberships[0];
    if (first) redirect(`/app/${first.tenantSlug}/dashboard`);
    redirect('/onboarding');
  }
  const t = await getTranslations('auth.home');

  return (
    <main className="min-h-screen bg-surface flex items-center justify-center p-6">
      <section className="w-full max-w-5xl grid gap-10 lg:grid-cols-[1.25fr_.75fr] items-center">
        <div>
          <p className="font-mono text-small uppercase tracking-widest text-primary">AI Operations Hub</p>
          <h1 className="mt-3 text-display font-bold text-ink tracking-tight max-w-3xl">{t('headline')}</h1>
          <p className="mt-5 text-hub-slate-600 text-body max-w-2xl">{t('body')}</p>
        </div>
        <div className="rounded-xl border border-hub-slate-200 bg-white p-6 shadow-card">
          <h2 className="text-h2 font-semibold text-ink">{t('start_title')}</h2>
          <p className="mt-2 text-hub-slate-600">{t('start_body')}</p>
          <div className="mt-6 grid gap-3">
            <Link href="/register" className="rounded-md bg-primary px-4 py-3 text-center font-semibold text-white hover:opacity-90">{t('create')}</Link>
            <Link href="/login" className="rounded-md border border-hub-slate-300 px-4 py-3 text-center font-semibold text-ink hover:bg-hub-slate-50">{t('sign_in')}</Link>
          </div>
        </div>
      </section>
    </main>
  );
}
