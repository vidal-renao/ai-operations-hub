import Link from 'next/link';

const DEMO_TENANTS = [
  { slug: 'grand-vista-hotel', name: 'Grand Vista Hotel',   industry: 'Hotel Operations' },
  { slug: 'novatech-msp',      name: 'NovaTech IT/MSP',     industry: 'IT / MSP' },
  { slug: 'lex-partners-legal',name: 'Lex & Partners Legal', industry: 'Legal Practice' },
] as const;

export default function HomePage() {
  return (
    <main className="min-h-screen bg-surface flex items-center justify-center p-8">
      <div className="max-w-xl w-full">
        <h1 className="text-display font-bold text-ink mb-1 tracking-tight">AI Operations Hub</h1>
        <p className="text-hub-slate-600 mb-10 text-body">
          M2 — dynamic menu engine. Each tenant renders a distinct sidebar from one build.
        </p>

        <div className="grid gap-3">
          {DEMO_TENANTS.map(t => (
            <Link
              key={t.slug}
              href={`/app/${t.slug}/dashboard`}
              className="flex items-center justify-between p-5 bg-white rounded-lg border border-hub-slate-200 shadow-card hover:shadow-float hover:border-primary transition-all group"
            >
              <div>
                <p className="font-semibold text-ink group-hover:text-primary transition-colors">{t.name}</p>
                <p className="text-small text-hub-slate-600 mt-0.5">{t.industry}</p>
              </div>
              <span className="text-hub-slate-400 group-hover:text-primary transition-colors text-lg">›</span>
            </Link>
          ))}
        </div>
      </div>
    </main>
  );
}
