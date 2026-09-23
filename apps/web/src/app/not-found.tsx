import Link from 'next/link';
import { getTranslations } from '@/lib/i18n';

/**
 * Branded top-level 404 (FR-HARD-02). Catch-all "coming soon" scaffolds already prevent nav dead
 * ends (FR-IMP-04); this covers genuinely unknown URLs with an on-brand surface instead of the
 * default Next.js not-found page.
 */
export default async function NotFound(): Promise<React.ReactElement> {
  const t = await getTranslations('not_found');
  return (
    <div className="min-h-screen flex items-center justify-center bg-surface p-6">
      <div className="max-w-md w-full rounded-lg border border-hub-slate-200 bg-white shadow-card p-8 text-center">
        <p className="font-mono text-small text-hub-slate-400 tabular">404</p>
        <h1 className="text-h2 font-bold text-ink mt-1">{t('title')}</h1>
        <p className="text-hub-slate-600 mt-3">
          {t('body')}
        </p>
        <Link
          href="/"
          className="inline-block mt-6 rounded-md bg-primary px-5 py-2.5 text-white text-body font-semibold hover:opacity-90"
        >
          {t('back')}
        </Link>
      </div>
    </div>
  );
}
