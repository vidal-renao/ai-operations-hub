'use client';

import { useRouter } from 'next/navigation';

interface Membership {
  tenantSlug: string;
  tenantName: string;
}

export function OrganizationSwitcher({ current, memberships, label = 'Organization' }: { current: string; memberships: readonly Membership[]; label?: string }) {
  const router = useRouter();
  if (memberships.length <= 1) return null;
  return (
    <label className="mt-3 block">
      <span className="sr-only">{label}</span>
      <select
        value={current}
        onChange={(event) => router.push(`/app/${encodeURIComponent(event.target.value)}/dashboard`)}
        className="w-full rounded-md border border-sidebar-active bg-ink px-2 py-1.5 text-small text-white focus:outline-none focus:ring-2 focus:ring-primary"
      >
        {memberships.map((membership) => <option key={membership.tenantSlug} value={membership.tenantSlug}>{membership.tenantName}</option>)}
      </select>
    </label>
  );
}
