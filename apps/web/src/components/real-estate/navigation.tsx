import Link from 'next/link';

export type RealEstateSection = 'properties' | 'prospects' | 'visits' | 'offers' | 'operations';

const sections: RealEstateSection[] = ['properties', 'prospects', 'visits', 'offers', 'operations'];

export function RealEstateNavigation({ tenantSlug, current, t }: {
  tenantSlug: string;
  current: RealEstateSection;
  t: (key: string) => string;
}) {
  return (
    <nav aria-label={t('navigation')} className="mb-6 flex flex-wrap gap-5 text-small">
      {sections.map((section) => (
        <Link key={section} href={`/app/${tenantSlug}/real-estate/${section}`}
          aria-current={current === section ? 'page' : undefined}
          className="text-primary hover:underline">
          {t(section)}
        </Link>
      ))}
    </nav>
  );
}
