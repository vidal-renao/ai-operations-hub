import { getOrganizationBySlug, getOrganizationSettings, withTenant } from '@hub/db';
import { notFound } from 'next/navigation';
import { requireTenantPermission } from '@/lib/authorization';
import { getTranslations } from '@/lib/i18n';
import { saveSettingsAction } from './actions';

interface Props { params: Promise<{ tenantSlug: string }>; searchParams: Promise<{ saved?: string; error?: string }> }

export default async function SettingsPage({ params, searchParams }: Props) {
  const { tenantSlug } = await params;
  const [query, t] = await Promise.all([searchParams, getTranslations('admin.settings')]);
  const session = await requireTenantPermission(tenantSlug, 'platform.admin');
  const org = await getOrganizationBySlug(tenantSlug);
  if (!org || !session.tenantId || org.id !== session.tenantId) notFound();
  const settings = await withTenant(org.id, (db) => getOrganizationSettings(db, org.id));

  return <div className="p-6 max-w-4xl space-y-8">
    <header><h1 className="text-h2 font-bold text-ink">{t('title')}</h1><p className="mt-1 text-hub-slate-600">{t('subtitle')}</p></header>
    {query.saved ? <p role="status" className="rounded-md bg-primary-bg px-4 py-3 text-ink">{t('saved')}</p> : null}
    {query.error ? <p role="alert" className="rounded-md bg-hub-slate-100 px-4 py-3 text-ink">{t('error')}</p> : null}
    <form action={saveSettingsAction} className="rounded-xl border border-hub-slate-200 bg-white p-6 shadow-card space-y-5">
      <input type="hidden" name="tenantSlug" value={tenantSlug} />
      <div className="grid gap-4 md:grid-cols-2">
        <label className="block"><span className="block text-small font-medium mb-1">{t('org_name')}</span><input name="name" defaultValue={org.name} minLength={2} maxLength={120} required className="w-full rounded-md border border-hub-slate-300 px-3 py-2" /></label>
        <label className="block"><span className="block text-small font-medium mb-1">{t('display_name')}</span><input name="displayName" defaultValue={settings?.displayName ?? ''} maxLength={120} className="w-full rounded-md border border-hub-slate-300 px-3 py-2" /></label>
        <label className="block"><span className="block text-small font-medium mb-1">{t('support_email')}</span><input type="email" name="supportEmail" defaultValue={settings?.supportEmail ?? ''} className="w-full rounded-md border border-hub-slate-300 px-3 py-2" /></label>
        <label className="block"><span className="block text-small font-medium mb-1">{t('region')}</span><input name="region" defaultValue={org.region} required maxLength={64} className="w-full rounded-md border border-hub-slate-300 px-3 py-2" /></label>
        <label className="block"><span className="block text-small font-medium mb-1">{t('default_language')}</span><select name="defaultLocale" defaultValue={settings?.defaultLocale ?? 'en'} className="w-full rounded-md border border-hub-slate-300 px-3 py-2 bg-white"><option value="en">English</option><option value="es">Español</option><option value="de">Deutsch</option></select></label>
        <label className="block"><span className="block text-small font-medium mb-1">{t('timezone')}</span><input name="timezone" defaultValue={settings?.timezone ?? 'UTC'} required maxLength={100} className="w-full rounded-md border border-hub-slate-300 px-3 py-2" /></label>
      </div>
      <label className="block"><span className="block text-small font-medium mb-1">{t('domains')}</span><textarea name="allowedEmailDomains" rows={2} defaultValue={(settings?.allowedEmailDomains ?? []).join(', ')} placeholder="company.com, subsidiary.ch" className="w-full rounded-md border border-hub-slate-300 px-3 py-2" /><span className="text-small text-hub-slate-500">{t('domains_hint')}</span></label>
      <label className="flex items-center gap-2"><input type="checkbox" name="aiEnabled" defaultChecked={settings?.aiEnabled ?? true} /><span className="font-medium text-ink">{t('ai_enabled')}</span></label>
      <button className="rounded-md bg-primary px-5 py-2.5 font-semibold text-white">{t('save')}</button>
    </form>
    <section className="rounded-xl border border-hub-slate-200 bg-white p-6 shadow-card">
      <h2 className="text-subhead font-semibold text-ink">{t('billing')}</h2>
      <dl className="mt-4 grid gap-3 sm:grid-cols-2"><div><dt className="text-small text-hub-slate-500">{t('current_plan')}</dt><dd className="font-semibold text-ink">{org.plan}</dd></div><div><dt className="text-small text-hub-slate-500">{t('status')}</dt><dd className="font-semibold text-ink">{org.status}</dd></div></dl>
      <p className="mt-4 text-small text-hub-slate-500">{t('billing_blocked')}</p>
    </section>
  </div>;
}
