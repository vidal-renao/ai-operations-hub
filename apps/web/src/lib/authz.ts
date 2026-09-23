import type { UserTenantAccess } from '@hub/db';
import type { SupabaseAuthUser } from './auth-api';

export function isVerifiedAuthUser(
  user: SupabaseAuthUser | null | undefined,
): user is SupabaseAuthUser & { id: string; email: string; email_confirmed_at: string } {
  return Boolean(
    user?.id &&
    user.email &&
    typeof user.email_confirmed_at === 'string' &&
    user.email_confirmed_at.length > 0,
  );
}

/** A client-provided tenant slug is only a selector; authority comes from server-loaded memberships. */
export function selectAuthorizedTenant(
  memberships: readonly UserTenantAccess[],
  tenantSlug: string | undefined,
): UserTenantAccess | undefined {
  if (!tenantSlug) return undefined;
  return memberships.find((membership) => membership.tenantSlug === tenantSlug);
}
