import Link from 'next/link';

export type CrmSection = 'contacts' | 'accounts' | 'deals' | 'tasks';

export function CrmNavigation({ tenantSlug, current, t }: {
  tenantSlug: string;
  current: CrmSection;
  t: (key: string) => string;
}) {
  const sections: CrmSection[] = ['contacts', 'accounts', 'deals', 'tasks'];
  return (
    <nav aria-label={t('navigation')} className="flex gap-5 flex-wrap text-small mb-6">
      {sections.map((section) => (
        <Link key={section} href={`/app/${tenantSlug}/crm/${section}`} aria-current={current === section ? 'page' : undefined} className="text-primary hover:underline">
          {t(`${section}.title`)}
        </Link>
      ))}
    </nav>
  );
}
