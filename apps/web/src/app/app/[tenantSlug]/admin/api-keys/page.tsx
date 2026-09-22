import { listApiKeys, withTenant } from '@hub/db';
import { requireTenantPermission } from '@/lib/authorization';
import { ApiKeyManager } from './api-key-manager';

interface Props { params: Promise<{ tenantSlug: string }> }

export default async function ApiKeysPage({ params }: Props) {
  const { tenantSlug } = await params;
  const session = await requireTenantPermission(tenantSlug, 'platform.admin');
  const tenantId = session.tenantId!;
  const rows = await withTenant(tenantId, (db) => listApiKeys(db, tenantId));
  const keys = rows.map((row) => ({
    id: row.id, name: row.name, keyPrefix: row.keyPrefix, scopes: row.scopes, status: row.status,
    createdAt: row.createdAt.toISOString(), lastUsedAt: row.lastUsedAt?.toISOString() ?? null,
  }));

  return <div className="p-6 max-w-6xl space-y-6"><header><h1 className="text-h2 font-bold text-ink">API keys</h1><p className="mt-1 text-hub-slate-600">Scoped credentials for external integrations. Keys are stored as one-way hashes.</p></header><ApiKeyManager tenantSlug={tenantSlug} keys={keys} /></div>;
}
