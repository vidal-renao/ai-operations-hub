import { cookies } from 'next/headers';
import {
  findHubUserByAuthId,
  listUserTenantAccess,
  upsertHubUserFromAuth,
  type UserTenantAccess,
} from '@hub/db';
import { ACCESS_COOKIE, getAuthUser } from './auth-api';
import { isVerifiedAuthUser, selectAuthorizedTenant } from './authz';

export interface Session {
  actorId: string;
  email: string;
  locale: string;
  permissions: readonly string[];
  tenantSlug?: string | undefined;
  tenantId?: string | undefined;
  tenantAuthorized: boolean;
  memberships: readonly UserTenantAccess[];
}

export interface GetSessionOptions {
  tenantSlug?: string | undefined;
}

/**
 * Single authentication + authorization seam.
 *
 * Identity is verified by Supabase Auth. Tenant authority comes only from hub.membership/hub.role.
 * A client slug is a selector, never proof of access.
 */
export async function getSession(opts: GetSessionOptions = {}): Promise<Session | null> {
  const store = await cookies();
  const accessToken = store.get(ACCESS_COOKIE)?.value;
  if (!accessToken) return null;

  let identity;
  try {
    identity = await getAuthUser(accessToken);
  } catch {
    return null;
  }

  if (!isVerifiedAuthUser(identity)) return null;

  let hubUser = await findHubUserByAuthId(identity.id);
  if (!hubUser) {
    const metadata = identity.user_metadata ?? {};
    hubUser = await upsertHubUserFromAuth({
      authUserId: identity.id,
      email: identity.email,
      name: typeof metadata['full_name'] === 'string' ? metadata['full_name'] : null,
      locale:
        metadata['locale'] === 'es' || metadata['locale'] === 'de' || metadata['locale'] === 'en'
          ? metadata['locale']
          : 'en',
    });
  }

  const memberships = await listUserTenantAccess(hubUser.id);
  const selected = selectAuthorizedTenant(memberships, opts.tenantSlug);

  return {
    actorId: hubUser.id,
    email: hubUser.email,
    locale: hubUser.locale,
    permissions: selected?.permissions ?? [],
    tenantSlug: selected?.tenantSlug,
    tenantId: selected?.tenantId,
    tenantAuthorized: opts.tenantSlug ? Boolean(selected) : true,
    memberships,
  };
}
