import Link from 'next/link';

export function MspNavigation({
  tenantSlug,
  current,
  t,
  canManage,
  showService = false,
}: {
  tenantSlug: string;
  current: 'contracts' | 'quotes' | 'settings' | 'assets' | 'maintenance';
  t: (key: string) => string;
  canManage: boolean;
  showService?: boolean;
}) {
  const sections = (showService
    ? (['contracts', 'quotes', 'assets', 'maintenance', 'settings'] as const)
    : (['contracts', 'quotes', 'settings'] as const)
  ).filter((section) => section !== 'settings' || canManage);
  return (
    <nav aria-label={t('msp.navigation')} className="flex gap-5 flex-wrap text-small mb-6">
      {sections.map((section) => (
        <Link
          key={section}
          href={`/app/${tenantSlug}/crm/msp/${section}`}
          aria-current={current === section ? 'page' : undefined}
          className="text-primary hover:underline"
        >
          {t(`msp.${section}.title`)}
        </Link>
      ))}
    </nav>
  );
}
