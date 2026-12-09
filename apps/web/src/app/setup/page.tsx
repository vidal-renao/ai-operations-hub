import { redirect } from 'next/navigation';
import { getSession } from '@/lib/auth';
import { createSupabaseServerClient, isSupabaseConfigured } from '@/lib/supabase-server';
import { getTranslations } from '@/lib/i18n';
import { setupCompanyAction } from '../auth/actions';

export const dynamic = 'force-dynamic';

export default async function SetupPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  if (!isSupabaseConfigured()) redirect('/login?error=configuration');
  const supabase = await createSupabaseServerClient();
  const { data, error: authError } = await supabase.auth.getUser();
  if (authError || !data.user) redirect('/login');
  const session = await getSession();
  if (session) redirect(`/app/${session.tenantSlug}/dashboard`);
  const t = await getTranslations('auth');
  const { error } = await searchParams;

  return (
    <main className="flex min-h-screen items-center justify-center bg-surface px-4">
      <section className="w-full max-w-md rounded-xl border border-hub-slate-200 bg-white p-8 shadow-sm">
        <h1 className="text-h2 font-bold text-ink">{t('company_title')}</h1>
        {error && <p role="alert" className="mt-4 text-body">{t('setup_error')}</p>}
        <form action={setupCompanyAction} className="mt-6 space-y-4">
          <label className="block font-medium text-ink">{t('company_name')}
            <input name="name" autoComplete="organization" required maxLength={255} className="mt-1 block w-full rounded-lg border border-hub-slate-300 px-3 py-2 focus:outline-primary" />
          </label>
          <label className="block font-medium text-ink">{t('sector')}
            <select name="industry" required defaultValue="" className="mt-1 block w-full rounded-lg border border-hub-slate-300 px-3 py-2 focus:outline-primary">
              <option value="" disabled>{t('choose_sector')}</option>
              {(['hotel', 'real_estate', 'it_msp'] as const).map((sector) => <option key={sector} value={sector}>{t(sector)}</option>)}
            </select>
          </label>
          <button className="w-full rounded-lg bg-primary px-4 py-2 font-medium text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary">{t('create_company')}</button>
        </form>
      </section>
    </main>
  );
}
