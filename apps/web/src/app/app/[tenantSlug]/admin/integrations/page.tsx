import { listKnowledgeSources, withTenant } from '@hub/db';
import { requireTenantPermission } from '@/lib/authorization';

const CONNECTORS = [
  ['sharepoint', 'SharePoint'],
  ['onedrive', 'OneDrive'],
  ['gdrive', 'Google Drive'],
  ['notion', 'Notion'],
  ['confluence', 'Confluence'],
] as const;

interface Props { params: Promise<{ tenantSlug: string }> }

export default async function IntegrationsPage({ params }: Props) {
  const { tenantSlug } = await params;
  const session = await requireTenantPermission(tenantSlug, 'platform.admin');
  const sources = session.tenantId
    ? await withTenant(session.tenantId, (db) => listKnowledgeSources(db, session.tenantId!))
    : [];

  return (
    <div className="p-6 max-w-5xl space-y-6">
      <header><h1 className="text-h2 font-bold text-ink">Integrations</h1><p className="mt-1 text-hub-slate-600">External knowledge connections are shown truthfully; none are marked connected without a verified source record.</p></header>
      <div className="grid gap-4 md:grid-cols-2">
        {CONNECTORS.map(([type, label]) => {
          const source = sources.find((item) => item.type === type);
          const state =
            source?.syncStatus === 'connected'
              ? 'connected'
              : source?.syncStatus === 'error'
                ? 'error'
                : 'needs_configuration';
          const labelState =
            state === 'connected' ? 'Connected' : state === 'error' ? 'Error' : 'Needs configuration';
          return <section key={type} className="rounded-xl border border-hub-slate-200 bg-white p-5 shadow-card">
            <div className="flex items-start justify-between gap-4"><div><h2 className="font-semibold text-ink">{label}</h2><p className="mt-1 text-small text-hub-slate-500">Knowledge source connector</p></div><span className="rounded-full bg-hub-slate-100 px-2.5 py-1 text-small font-medium text-hub-slate-600">{labelState}</span></div>
            {state === 'connected'
              ? <p className="mt-4 text-body text-hub-slate-600">External connection verified. Sync status: <strong>{source!.syncStatus}</strong>.</p>
              : state === 'error'
                ? <p className="mt-4 text-body text-hub-slate-600">A registered source is reporting an error. Re-verify the external credentials before relying on sync.</p>
                : <p className="mt-4 text-body text-hub-slate-600">OAuth/application credentials have not been verified for this tenant. Connection controls stay disabled rather than simulating success.</p>}
          </section>;
        })}
      </div>
    </div>
  );
}
