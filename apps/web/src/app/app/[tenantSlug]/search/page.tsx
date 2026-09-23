import Link from 'next/link';
import { hasPermission } from '@hub/core';
import { searchTenantContent, withTenant } from '@hub/db';
import { requireTenantPermission } from '@/lib/authorization';
import { getTranslations } from '@/lib/i18n';

interface Props { params: Promise<{ tenantSlug: string }>; searchParams: Promise<{ q?: string }> }

export default async function SearchPage({ params, searchParams }: Props) {
  const { tenantSlug } = await params;
  const [{ q = '' }, t] = await Promise.all([searchParams, getTranslations('platform.search')]);
  const session = await requireTenantPermission(tenantSlug, 'platform.search.use');
  const term=q.trim().slice(0,200);
  const results=term.length>=2&&session.tenantId?await withTenant(session.tenantId,(db)=>searchTenantContent(db,session.tenantId!,term,{tickets:hasPermission(session.permissions,'itsm.ticket.view'),documents:hasPermission(session.permissions,'docs.view'),limit:30})):[];

  return <div className="p-6 max-w-5xl space-y-6">
    <header><h1 className="text-h2 font-bold text-ink">{t('title')}</h1><p className="mt-1 text-hub-slate-600">{t('subtitle')}</p></header>
    <form className="flex gap-2" action={`/app/${tenantSlug}/search`}><input name="q" defaultValue={term} minLength={2} maxLength={200} placeholder={t('placeholder')} className="min-w-0 flex-1 rounded-md border border-hub-slate-300 px-3 py-2.5" /><button className="rounded-md bg-primary px-5 py-2.5 font-semibold text-white">{t('submit')}</button></form>
    {term.length>=2&&results.length===0?<p className="py-12 text-center text-hub-slate-500">{t('empty')}</p>:null}
    <div className="space-y-3">{results.map((result,index)=>{const href=result.href?`/app/${tenantSlug}${result.href}`:null;const card=<article className="rounded-lg border border-hub-slate-200 bg-white p-4 shadow-card"><div className="flex items-center gap-2"><span className="rounded bg-hub-slate-100 px-2 py-0.5 text-small uppercase text-hub-slate-600">{result.type}</span><h2 className="font-semibold text-ink">{result.title}</h2></div><p className="mt-2 text-body text-hub-slate-600">{result.excerpt||t('no_excerpt')}</p></article>;return href?<Link key={`${result.type}-${result.id}-${index}`} href={href} className="block hover:opacity-90">{card}</Link>:<div key={`${result.type}-${result.id}-${index}`}>{card}</div>;})}</div>
  </div>;
}
