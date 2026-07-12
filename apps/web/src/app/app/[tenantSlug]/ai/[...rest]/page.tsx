import { ComingSoon } from '@/components/coming-soon';

interface Props {
  params: Promise<{ tenantSlug: string; rest: string[] }>;
}

/** Catches unbuilt AI routes (e.g. /ai/agents — M6) below real copilot/workflows. */
export default async function AiCatchAll({ params }: Props): Promise<React.ReactElement> {
  const { tenantSlug, rest } = await params;
  return <ComingSoon tenantSlug={tenantSlug} href={`/ai/${rest.join('/')}`} />;
}
