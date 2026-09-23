import { notFound } from 'next/navigation';
import { getOrganizationBySlug, listAssets, withTenant } from '@hub/db';
import { AssetManager } from '@/components/itsm/asset-manager';
import { getMessages, getTranslations } from '@/lib/i18n';
import { requireTenantPermission } from '@/lib/authorization';
import { TrpcProvider } from '@/lib/trpc/provider';

interface Props { params: Promise<{ tenantSlug: string }> }

export default async function AssetsPage({ params }: Props) {
  const { tenantSlug } = await params;
  await requireTenantPermission(tenantSlug, 'itsm.asset.manage');
  const [org, t, messages] = await Promise.all([
    getOrganizationBySlug(tenantSlug),
    getTranslations('itsm.assets'),
    getMessages('itsm.assets'),
  ]);
  if (!org) notFound();
  const assets = await withTenant(org.id, (db) => listAssets(db, org.id));

  return (
    <div className="max-w-6xl p-6">
      <div className="mb-6">
        <p className="font-mono text-small uppercase tracking-widest text-primary">ITSM / CMDB</p>
        <h1 className="mt-2 text-h2 font-bold text-ink">{t('title')}</h1>
        <p className="mt-1 max-w-2xl text-hub-slate-600">{t('subtitle')}</p>
      </div>
      <TrpcProvider>
        <AssetManager tenantSlug={tenantSlug} assets={assets} messages={messages} />
      </TrpcProvider>
    </div>
  );
}
