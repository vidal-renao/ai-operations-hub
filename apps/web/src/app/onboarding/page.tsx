import { redirect } from 'next/navigation';
import { hubConfig } from '@hub/core';
import { getSession } from '@/lib/auth';
import { getMessages, getTranslations } from '@/lib/i18n';
import { OnboardingForm } from './onboarding-form';

export default async function OnboardingPage() {
  const session = await getSession();
  if (!session) redirect('/login');
  const existing = session.memberships[0];
  if (existing) redirect(`/app/${existing.tenantSlug}/dashboard`);
  const [t, messages] = await Promise.all([getTranslations('onboarding'), getMessages('onboarding')]);

  return <main className="min-h-screen bg-surface flex items-center justify-center px-4 py-10">
    <section className="w-full max-w-xl rounded-xl border border-hub-slate-200 bg-white p-7 shadow-card">
      <p className="font-mono text-small uppercase tracking-widest text-primary">{t('eyebrow')}</p>
      <h1 className="mt-3 text-h2 font-bold text-ink">{t('title')}</h1>
      <p className="mt-2 text-hub-slate-600">{t('subtitle')}</p>
      <OnboardingForm templates={hubConfig.industryTemplates.templates} messages={messages} />
    </section>
  </main>;
}
