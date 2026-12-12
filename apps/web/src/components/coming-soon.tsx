import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getAllManifests } from '@hub/modules';
import { getPlatformText } from '@/lib/platform';
import { navLabel } from '@/lib/platform-text';

/**
 * Honest placeholder for a nav destination that is a real menu entry but whose
 * page is not built yet (FR-IMP-04 — no dead ends). Only renders for hrefs that
 * an actual manifest nav entry points to; anything else is a genuine 404.
 */
export async function ComingSoon({ tenantSlug, href }: { tenantSlug: string; href: string }): Promise<React.ReactElement> {
  const entry = getAllManifests()
    .flatMap((m) => m.nav)
    .find((n) => n.href === href);

  if (!entry) notFound();

  const { t, messages } = await getPlatformText();

  return (
    <div className="p-6 max-w-2xl">
      <div className="rounded-lg border border-hub-slate-200 bg-white shadow-card p-8">
        <p className="text-small uppercase tracking-wide text-hub-slate-600 font-semibold">{t('coming_soon.label')}</p>
        <h1 className="text-h2 font-bold text-ink mt-1">{navLabel(messages, entry.href, entry.label)}</h1>
        <p className="text-hub-slate-600 mt-3">{t('coming_soon.body')}</p>
        <Link
          href={`/app/${tenantSlug}/dashboard`}
          className="inline-block mt-6 text-primary hover:underline text-body"
        >
          <span aria-hidden="true">← </span>{t('coming_soon.back')}
        </Link>
      </div>
    </div>
  );
}
