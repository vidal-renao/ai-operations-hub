import { redirect } from 'next/navigation';
import { hubConfig } from '@hub/core';
import { getSession } from '@/lib/auth';
import { OnboardingForm } from './onboarding-form';

export default async function OnboardingPage() {
  const session = await getSession();
  if (!session) redirect('/login');
  const existing = session.memberships[0];
  if (existing) redirect(`/app/${existing.tenantSlug}/dashboard`);

  return (
    <main className="min-h-screen bg-surface flex items-center justify-center px-4 py-10">
      <section className="w-full max-w-xl rounded-xl border border-hub-slate-200 bg-white p-7 shadow-card">
        <p className="font-mono text-small uppercase tracking-widest text-primary">Workspace setup</p>
        <h1 className="mt-3 text-h2 font-bold text-ink">Configure your organization</h1>
        <p className="mt-2 text-hub-slate-600">
          Choose a starting template. AI Operations Hub stays one platform; modules can be activated or removed later.
        </p>
        <OnboardingForm templates={hubConfig.industryTemplates.templates} />
      </section>
    </main>
  );
}
