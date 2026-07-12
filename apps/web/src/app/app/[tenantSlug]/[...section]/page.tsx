import { ComingSoon } from '@/components/coming-soon';

interface Props {
  params: Promise<{ tenantSlug: string; section: string[] }>;
}

/** Catches unbuilt top-level module routes (/crm/*, /documents, /knowledge, industry modules). */
export default async function SectionCatchAll({ params }: Props): Promise<React.ReactElement> {
  const { tenantSlug, section } = await params;
  return <ComingSoon tenantSlug={tenantSlug} href={`/${section.join('/')}`} />;
}
