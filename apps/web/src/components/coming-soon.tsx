import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getAllManifests } from '@hub/modules';

/**
 * Honest placeholder for a nav destination that is a real menu entry but whose
 * page is not built yet (FR-IMP-04 — no dead ends). Only renders for hrefs that
 * an actual manifest nav entry points to; anything else is a genuine 404.
 */
export function ComingSoon({ tenantSlug, href }: { tenantSlug: string; href: string }): React.ReactElement {
  const entry = getAllManifests()
    .flatMap((m) => m.nav)
    .find((n) => n.href === href);

  if (!entry) notFound();

  return (
    <div className="p-6 max-w-2xl">
      <div className="rounded-lg border border-hub-slate-200 bg-white shadow-card p-8">
        <p className="text-small uppercase tracking-wide text-hub-slate-400 font-semibold">Coming soon</p>
        <h1 className="text-h2 font-bold text-ink mt-1">{entry.label}</h1>
        <p className="text-hub-slate-600 mt-3">
          This section is part of the platform but isn’t built yet. The navigation, permissions and
          data model are already in place — the screen is on the roadmap.
        </p>
        <Link
          href={`/app/${tenantSlug}/dashboard`}
          className="inline-block mt-6 text-primary hover:underline text-body"
        >
          ← Back to dashboard
        </Link>
      </div>
    </div>
  );
}
