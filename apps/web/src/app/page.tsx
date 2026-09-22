import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getSession } from '@/lib/auth';

export default async function HomePage() {
  const session = await getSession();
  if (session) {
    const first = session.memberships[0];
    if (first) redirect(`/app/${first.tenantSlug}/dashboard`);
    redirect('/onboarding');
  }

  return (
    <main className="min-h-screen bg-surface flex items-center justify-center p-6">
      <section className="w-full max-w-5xl grid gap-10 lg:grid-cols-[1.25fr_.75fr] items-center">
        <div>
          <p className="font-mono text-small uppercase tracking-widest text-primary">AI Operations Hub</p>
          <h1 className="mt-3 text-display font-bold text-ink tracking-tight max-w-3xl">
            One operating layer for people, workflows and AI.
          </h1>
          <p className="mt-5 text-hub-slate-600 text-body max-w-2xl">
            A multi-tenant operations platform that adapts to each company through industry templates,
            active modules, roles and permissions — never code forks.
          </p>
        </div>
        <div className="rounded-xl border border-hub-slate-200 bg-white p-6 shadow-card">
          <h2 className="text-h2 font-semibold text-ink">Start your workspace</h2>
          <p className="mt-2 text-hub-slate-600">Create an account or continue with an existing one.</p>
          <div className="mt-6 grid gap-3">
            <Link href="/register" className="rounded-md bg-primary px-4 py-3 text-center font-semibold text-white hover:opacity-90">
              Create account
            </Link>
            <Link href="/login" className="rounded-md border border-hub-slate-300 px-4 py-3 text-center font-semibold text-ink hover:bg-hub-slate-50">
              Sign in
            </Link>
          </div>
        </div>
      </section>
    </main>
  );
}
