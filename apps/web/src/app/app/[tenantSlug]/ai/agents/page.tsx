import { requireTenantAccess } from '@/app/app/[tenantSlug]/authorize';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getOrganizationBySlug, withTenant, listAgents } from '@hub/db';
import { getTranslations } from '@/lib/i18n';

interface Props {
  params: Promise<{ tenantSlug: string }>;
}

const STATUS_STYLES: Record<string, string> = {
  draft:    'bg-hub-slate-100 text-hub-slate-500',
  active:   'bg-primary-bg text-primary',
  archived: 'bg-warning-bg text-warning',
};

export default async function AgentsPage({ params }: Props): Promise<React.ReactElement> {
  const { tenantSlug } = await params;
  await requireTenantAccess(tenantSlug, 'ai.agents.manage');
  const [t, org] = await Promise.all([
    getTranslations('agents'),
    getOrganizationBySlug(tenantSlug),
  ]);
  if (!org) notFound();

  const agents = await withTenant(org.id, (db) => listAgents(db, org.id));
  const base = `/app/${tenantSlug}/ai/agents`;

  return (
    <div className="p-6 max-w-4xl">
      <header className="mb-6 flex items-center justify-between">
        <div>
          <h1 className="text-h2 font-bold text-ink">{t('title')}</h1>
          <p className="text-hub-slate-600 mt-1">{t('subtitle').replace('{tenant}', org.name)}</p>
        </div>
        <Link
          href={`${base}/new`}
          className="rounded-md bg-ai px-4 py-2 text-white text-body font-semibold hover:opacity-90"
        >
          {t('new')}
        </Link>
      </header>

      {agents.length === 0 ? (
        <p className="text-hub-slate-600 py-12 text-center rounded-lg border border-hub-slate-200 bg-white">
          {t('empty')}
        </p>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2">
          {agents.map((a) => (
            <li key={a.id}>
              <Link
                href={`${base}/${a.id}`}
                className="block rounded-lg border border-hub-slate-200 bg-white shadow-card p-4 hover:border-ai transition-colors"
              >
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-subhead font-semibold text-ink truncate">{a.name}</h2>
                  <span className={`px-2 py-0.5 rounded-full text-small whitespace-nowrap ${STATUS_STYLES[a.status] ?? ''}`}>
                    {t(`status.${a.status}`)}
                  </span>
                </div>
                {a.specialty && <p className="text-small text-hub-slate-600 mt-1 truncate">{a.specialty}</p>}
                <p className="text-small text-hub-slate-400 mt-2 font-mono truncate">{a.model}</p>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
