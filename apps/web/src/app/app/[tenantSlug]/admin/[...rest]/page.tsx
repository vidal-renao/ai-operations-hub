import { ComingSoon } from '@/components/coming-soon';

interface Props {
  params: Promise<{ tenantSlug: string; rest: string[] }>;
}

/** Catches unbuilt admin routes (/admin/users, /admin/settings) below real /admin/audit. */
export default async function AdminCatchAll({ params }: Props): Promise<React.ReactElement> {
  const { tenantSlug, rest } = await params;
  return <ComingSoon tenantSlug={tenantSlug} href={`/admin/${rest.join('/')}`} />;
}
