import { findActiveMemberPermissions, findSessionByTokenHash, getOrganizationBySlug } from '@hub/db';
import type { SessionStore } from './auth-session.js';

/** Production SessionStore over @hub/db (server-only). */
export const dbSessionStore: SessionStore = {
  findSession: (tokenHash) => findSessionByTokenHash(tokenHash),
  findTenantId: async (slug) => (await getOrganizationBySlug(slug))?.id ?? null,
  findMemberPermissions: (tenantId, userId) => findActiveMemberPermissions(tenantId, userId),
};
