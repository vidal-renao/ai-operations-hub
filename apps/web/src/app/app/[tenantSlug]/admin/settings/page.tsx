import { getOrganizationBySlug, getOrganizationSettings, withTenant } from '@hub/db';
import { notFound } from 'next/navigation';
import { requireTenantPermission } from '@/lib/authorization';
import { saveSettingsAction } from './actions';

interface Props {
  params: Promise<{ tenantSlug: string }>;
  searchParams: Promise<{ saved?: string; error?: string }>;
}

export default async function SettingsPage({ params, searchParams }: Props) {
  const { tenantSlug } = await params;
  const query = await searchParams;
  const session = await requireTenantPermission(tenantSlug, 'platform.admin');
  const org = await getOrganizationBySlug(tenantSlug);
  if (!org || !session.tenantId || org.id !== session.tenantId) notFound();

  const settings = await withTenant(org.id, (db) => getOrganizationSettings(db, org.id));

  return (
    <div className="p-6 max-w-4xl space-y-8">
      <header>
        <h1 className="text-h2 font-bold text-ink">Organization settings</h1>
        <p className="mt-1 text-hub-slate-600">Shared configuration for this tenant. Secrets are never stored here.</p>
      </header>

      {query.saved ? <p role="status" className="rounded-md bg-primary-bg px-4 py-3 text-ink">Settings saved.</p> : null}
      {query.error ? <p role="alert" className="rounded-md bg-hub-slate-100 px-4 py-3 text-ink">Check the values and try again.</p> : null}

      <form action={saveSettingsAction} className="rounded-xl border border-hub-slate-200 bg-white p-6 shadow-card space-y-5">
        <input type="hidden" name="tenantSlug" value={tenantSlug} />
        <div className="grid gap-4 md:grid-cols-2">
          <label className="block"><span className="block text-small font-medium mb-1">Organization name</span><input name="name" defaultValue={org.name} minLength={2} maxLength={120} required className="w-full rounded-md border border-hub-slate-300 px-3 py-2" /></label>
          <label className="block"><span className="block text-small font-medium mb-1">Display name</span><input name="displayName" defaultValue={settings?.displayName ?? ''} maxLength={120} className="w-full rounded-md border border-hub-slate-300 px-3 py-2" /></label>
          <label className="block"><span className="block text-small font-medium mb-1">Support email</span><input type="email" name="supportEmail" defaultValue={settings?.supportEmail ?? ''} className="w-full rounded-md border border-hub-slate-300 px-3 py-2" /></label>
          <label className="block"><span className="block text-small font-medium mb-1">Region</span><input name="region" defaultValue={org.region} required maxLength={64} className="w-full rounded-md border border-hub-slate-300 px-3 py-2" /></label>
          <label className="block"><span className="block text-small font-medium mb-1">Default language</span><select name="defaultLocale" defaultValue={settings?.defaultLocale ?? 'en'} className="w-full rounded-md border border-hub-slate-300 px-3 py-2 bg-white"><option value="en">English</option><option value="es">Español</option><option value="de">Deutsch</option></select></label>
          <label className="block"><span className="block text-small font-medium mb-1">Timezone</span><input name="timezone" defaultValue={settings?.timezone ?? 'UTC'} required maxLength={100} className="w-full rounded-md border border-hub-slate-300 px-3 py-2" /></label>
        </div>
        <label className="block"><span className="block text-small font-medium mb-1">Allowed email domains</span><textarea name="allowedEmailDomains" rows={2} defaultValue={(settings?.allowedEmailDomains ?? []).join(', ')} placeholder="company.com, subsidiary.ch" className="w-full rounded-md border border-hub-slate-300 px-3 py-2" /><span className="text-small text-hub-slate-500">Optional onboarding policy; comma separated.</span></label>
        <label className="flex items-center gap-2"><input type="checkbox" name="aiEnabled" defaultChecked={settings?.aiEnabled ?? true} /><span className="font-medium text-ink">Enable AI features for this organization</span></label>
        <button className="rounded-md bg-primary px-5 py-2.5 font-semibold text-white">Save changes</button>
      </form>

      <section className="rounded-xl border border-hub-slate-200 bg-white p-6 shadow-card">
        <h2 className="text-subhead font-semibold text-ink">Billing</h2>
        <dl className="mt-4 grid gap-3 sm:grid-cols-2">
          <div><dt className="text-small text-hub-slate-500">Current plan</dt><dd className="font-semibold text-ink">{org.plan}</dd></div>
          <div><dt className="text-small text-hub-slate-500">Status</dt><dd className="font-semibold text-ink">{org.status}</dd></div>
        </dl>
        <p className="mt-4 text-small text-hub-slate-500">Self-service Stripe checkout becomes available only after the production price catalog and verified Stripe secrets are configured. No simulated checkout is exposed.</p>
      </section>
    </div>
  );
}
