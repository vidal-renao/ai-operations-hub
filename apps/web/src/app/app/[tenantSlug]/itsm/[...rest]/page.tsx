import { ComingSoon } from '@/components/coming-soon';

interface Props {
  params: Promise<{ tenantSlug: string; rest: string[] }>;
}

/** Catches unbuilt ITSM routes (e.g. /itsm/assets) below the real /itsm/tickets. */
export default async function ItsmCatchAll({ params }: Props): Promise<React.ReactElement> {
  const { tenantSlug, rest } = await params;
  return <ComingSoon tenantSlug={tenantSlug} href={`/itsm/${rest.join('/')}`} />;
}
