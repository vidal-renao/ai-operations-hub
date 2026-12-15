import Link from 'next/link';

export type HotelSection = 'guests' | 'rooms' | 'reservations' | 'settings';

export function HotelNavigation({
  tenantSlug,
  current,
  t,
  canManage,
}: {
  tenantSlug: string;
  current: HotelSection;
  t: (key: string) => string;
  canManage: boolean;
}) {
  const sections: HotelSection[] = ['guests', 'rooms', 'reservations'];
  if (canManage) sections.push('settings');
  return (
    <nav aria-label={t('navigation')} className="flex gap-5 flex-wrap text-small mb-6">
      {sections.map((section) => (
        <Link
          key={section}
          href={`/app/${tenantSlug}/hotel/${section}`}
          aria-current={current === section ? 'page' : undefined}
          className="text-primary hover:underline"
        >
          {t(`${section}.title`)}
        </Link>
      ))}
    </nav>
  );
}
