import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getRequestLocale, getTranslations } from '@/lib/i18n';
import { navCopy } from '@/components/sidebar/nav-copy';
import { getOrganizationBySlug } from '@/lib/db';
import { requireTenantPermission } from '@/lib/authorization';
import { resolveScaffoldTarget } from './scaffold-target';

/**
 * Honest placeholder for a manifest destination that does not yet have an approved functional
 * implementation. Direct URLs are held to the same active-module + permission contract as nav.
 */
export async function ComingSoon({ tenantSlug, href }: { tenantSlug: string; href: string }): Promise<React.ReactElement> {
  const tenant = await getOrganizationBySlug(tenantSlug);
  if (!tenant) notFound();

  const target = resolveScaffoldTarget(href, tenant.activeModules);
  if (!target) notFound();

  await requireTenantPermission(tenantSlug, target.requiredPermission);

  const [t, locale] = await Promise.all([
    getTranslations('scaffold'),
    getRequestLocale(),
  ]);

  return (
    <div className="p-6 max-w-2xl">
      <div className="rounded-lg border border-hub-slate-200 bg-white shadow-card p-8">
        <p className="text-small uppercase tracking-wide text-hub-slate-400 font-semibold">{t('eyebrow')}</p>
        <h1 className="text-h2 font-bold text-ink mt-1">{navCopy(locale, target.label)}</h1>
        <p className="text-hub-slate-600 mt-3">{t('body')}</p>
        <Link
          href={`/app/${tenantSlug}/dashboard`}
          className="inline-block mt-6 text-primary hover:underline text-body"
        >
          ← {t('back')}
        </Link>
      </div>
    </div>
  );
}
