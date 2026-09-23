import { listApiKeys, withTenant } from '@hub/db';
import { requireTenantPermission } from '@/lib/authorization';
import { getMessages, getTranslations } from '@/lib/i18n';
import { ApiKeyManager } from './api-key-manager';

interface Props { params: Promise<{ tenantSlug: string }> }

export default async function ApiKeysPage({ params }: Props) {
  const { tenantSlug } = await params;
  const [session,t,messages]=await Promise.all([requireTenantPermission(tenantSlug,'platform.admin'),getTranslations('admin.api_keys'),getMessages('admin.api_keys')]);
  const tenantId=session.tenantId!;
  const rows=await withTenant(tenantId,(db)=>listApiKeys(db,tenantId));
  const keys=rows.map((row)=>({id:row.id,name:row.name,keyPrefix:row.keyPrefix,scopes:row.scopes,status:row.status,createdAt:row.createdAt.toISOString(),lastUsedAt:row.lastUsedAt?.toISOString()??null}));
  return <div className="p-6 max-w-6xl space-y-6"><header><h1 className="text-h2 font-bold text-ink">{t('title')}</h1><p className="mt-1 text-hub-slate-600">{t('subtitle')}</p></header><ApiKeyManager tenantSlug={tenantSlug} keys={keys} messages={messages} /></div>;
}
