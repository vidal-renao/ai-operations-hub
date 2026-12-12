/**
 * Where a signed-in user lands (spec 0009: "tenant picker if the user has >1 membership").
 * Pure so it is unit-testable; the page supplies the tenants from `listUserTenants`.
 */
export interface LandingTenant {
  slug: string;
  name: string;
  industry: string;
}

export type Landing =
  | { readonly kind: 'none' }
  | { readonly kind: 'redirect'; readonly slug: string }
  | { readonly kind: 'pick'; readonly tenants: readonly LandingTenant[] };

export function decideLanding(tenants: readonly LandingTenant[]): Landing {
  const [only, second] = tenants;
  if (!only) return { kind: 'none' };
  if (!second) return { kind: 'redirect', slug: only.slug };
  const sorted = [...tenants].sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
  return { kind: 'pick', tenants: sorted };
}
