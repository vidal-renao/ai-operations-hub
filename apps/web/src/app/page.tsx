import Link from 'next/link';
import { redirect } from 'next/navigation';
import { listUserTenants } from '@hub/db';
import { getSession } from '@/lib/auth';
import { decideLanding } from '@/lib/auth-landing';
import type { LandingTenant } from '@/lib/auth-landing';
import { parseAuthMode } from '@/lib/auth-session';
import { getTranslations } from '@/lib/i18n';

// AUTH_MODE is read at request time (demo shows the fixed demo list, entra the user's own tenants).
export const dynamic = 'force-dynamic';

const DEMO_TENANTS: readonly LandingTenant[] = [
  { slug: 'grand-vista-hotel', name: 'Grand Vista Hotel',   industry: 'Hotel Operations' },
  { slug: 'novatech-msp',      name: 'NovaTech IT/MSP',     industry: 'IT / MSP' },
  { slug: 'lex-partners-legal',name: 'Lex & Partners Legal', industry: 'Legal Practice' },
];

function TenantLinks({ tenants }: { tenants: readonly LandingTenant[] }) {
  return (
    <div className="grid gap-3">
      {tenants.map(t => (
        <Link
          key={t.slug}
          href={`/app/${t.slug}/dashboard`}
          className="flex items-center justify-between p-5 bg-white rounded-lg border border-hub-slate-200 shadow-card hover:shadow-float hover:border-primary transition-all group"
        >
          <div>
            <p className="font-semibold text-ink group-hover:text-primary transition-colors">{t.name}</p>
            <p className="text-small text-hub-slate-600 mt-0.5">{t.industry}</p>
          </div>
          <span className="text-hub-slate-600 group-hover:text-primary transition-colors text-lg">›</span>
        </Link>
      ))}
    </div>
  );
}

function Shell({ title, subtitle, children }: { title: string; subtitle: string; children?: React.ReactNode }) {
  return (
    <main className="min-h-screen bg-surface flex items-center justify-center p-8">
      <div className="max-w-xl w-full">
        <h1 className="text-display font-bold text-ink mb-1 tracking-tight">{title}</h1>
        <p className="text-hub-slate-600 mb-10 text-body">{subtitle}</p>
        {children}
      </div>
    </main>
  );
}

export default async function HomePage() {
  if (parseAuthMode(process.env['AUTH_MODE']) !== 'entra') {
    return (
      <Shell
        title="AI Operations Hub"
        subtitle="M2 — dynamic menu engine. Each tenant renders a distinct sidebar from one build."
      >
        <TenantLinks tenants={DEMO_TENANTS} />
      </Shell>
    );
  }

  // entra: the tenant picker lists ONLY the user's own active memberships (spec 0009).
  const session = await getSession();
  if (!session.authenticated) redirect('/login');
  const landing = decideLanding(await listUserTenants(session.actorId));
  if (landing.kind === 'redirect') redirect(`/app/${landing.slug}/dashboard`);

  const t = await getTranslations('auth.picker');
  return landing.kind === 'pick' ? (
    <Shell title={t('title')} subtitle={t('subtitle')}>
      <TenantLinks tenants={landing.tenants} />
    </Shell>
  ) : (
    <Shell title={t('title')} subtitle="">
      <p role="status" className="text-hub-slate-600 text-body">{t('none')}</p>
    </Shell>
  );
}
