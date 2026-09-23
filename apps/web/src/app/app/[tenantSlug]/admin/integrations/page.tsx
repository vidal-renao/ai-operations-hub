import { listKnowledgeSources, withTenant } from '@hub/db';
import { requireTenantPermission } from '@/lib/authorization';
import { getTranslations } from '@/lib/i18n';
import { connectorConfigurationSummary } from '@/lib/integrations/connector-config';

const CONNECTORS = [['sharepoint','SharePoint'],['onedrive','OneDrive'],['gdrive','Google Drive'],['notion','Notion'],['confluence','Confluence']] as const;
interface Props { params: Promise<{ tenantSlug: string }> }

export default async function IntegrationsPage({ params }: Props) {
  const { tenantSlug } = await params;
  const [session, t] = await Promise.all([
    requireTenantPermission(tenantSlug, 'platform.admin'),
    getTranslations('admin.integrations'),
  ]);
  const sources = session.tenantId ? await withTenant(session.tenantId, (db) => listKnowledgeSources(db, session.tenantId!)) : [];
  const configured = connectorConfigurationSummary();

  return <div className="p-6 max-w-5xl space-y-6">
    <header><h1 className="text-h2 font-bold text-ink">{t('title')}</h1><p className="mt-1 text-hub-slate-600">{t('subtitle')}</p></header>
    <div className="grid gap-4 md:grid-cols-2">{CONNECTORS.map(([type,label]) => {
      const source=sources.find((item)=>item.type===type);
      const state=source?.syncStatus==='connected'?'connected':source?.syncStatus==='error'?'error':configured[type]?'available':'needs';
      return <section key={type} className="rounded-xl border border-hub-slate-200 bg-white p-5 shadow-card">
        <div className="flex items-start justify-between gap-4"><div><h2 className="font-semibold text-ink">{label}</h2><p className="mt-1 text-small text-hub-slate-500">{t('connector')}</p></div><span className="rounded-full bg-hub-slate-100 px-2.5 py-1 text-small font-medium text-hub-slate-600">{t(state)}</span></div>
        {state==='connected'?<p className="mt-4 text-body text-hub-slate-600">{t('connected_body')} {t('sync_status')}: <strong>{source!.syncStatus}</strong>.</p>:state==='error'?<p className="mt-4 text-body text-hub-slate-600">{t('error_body')}</p>:state==='available'?<p className="mt-4 text-body text-hub-slate-600">{t('available_body')}</p>:<p className="mt-4 text-body text-hub-slate-600">{t('needs_body')}</p>}
      </section>;
    })}</div>
  </div>;
}
