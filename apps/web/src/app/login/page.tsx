import { notFound } from 'next/navigation';
import { signInWithEntra } from '@/lib/auth-handlers';
import { parseAuthMode } from '@/lib/auth-session';
import { getTranslations } from '@/lib/i18n';

// AUTH_MODE is read at request time: never prerender this page (it would freeze the build-time mode).
export const dynamic = 'force-dynamic';

interface LoginPageProps {
  searchParams: Promise<{ error?: string }>;
}

async function signInWithMicrosoft(): Promise<void> {
  'use server';
  await signInWithEntra('/');
}

export default async function LoginPage({ searchParams }: LoginPageProps) {
  if (parseAuthMode(process.env['AUTH_MODE']) !== 'entra') notFound();
  const { error } = await searchParams;
  const t = await getTranslations('auth');
  // Auth.js error codes are mapped to a fixed set of messages; the raw code is never rendered.
  const message = error ? (t(`errors.${error}`) || t('errors.default')) : '';

  return (
    <main className="min-h-screen bg-surface flex items-center justify-center p-8">
      <div className="max-w-md w-full bg-white rounded-lg border border-hub-slate-200 shadow-card p-8">
        <h1 className="text-display font-bold text-ink mb-2 tracking-tight">{t('title')}</h1>
        <p className="text-hub-slate-600 mb-6 text-body">{t('subtitle')}</p>
        {message && (
          <p role="alert" className="mb-4 text-small text-red-700">{message}</p>
        )}
        <form action={signInWithMicrosoft}>
          <button type="submit" className="w-full rounded-md bg-primary px-4 py-2 font-semibold text-white hover:opacity-90">
            {t('button')}
          </button>
        </form>
      </div>
    </main>
  );
}
