/**
 * Sign-in decision for Microsoft Entra ID (T-1053 task 4, OQ-018 option A).
 *
 * Only PRE-EXISTING users can sign in; there is no automatic sign-up. The first login of a
 * pre-existing user links the IdP identity to their `hub.user` when the email matches, they
 * have an active membership and no other identity is linked. Everything else is rejected.
 *
 * OQ-020 A: the `email` claim of a multi-tenant Entra directory is not proof of ownership, so
 * first-link-by-email would be trust-on-first-use. Mitigation: only tokens from an explicitly allowed
 * Entra tenant (`allowedTenantIds`) are accepted at all, fail-closed (empty list = nobody). This is
 * checked on EVERY sign-in, so removing a tenant from the list also cuts off already-linked identities.
 */
import { validateEntraIssuer } from './auth-entra.js';

export interface SignInStore {
  findUserIdByAccount(provider: string, providerAccountId: string): Promise<string | null>;
  findUserByEmail(email: string): Promise<{ id: string } | null>;
  hasLinkedIdentity(userId: string): Promise<boolean>;
  hasActiveMembership(userId: string): Promise<boolean>;
  linkIdentity(input: { userId: string; provider: string; providerAccountId: string }): Promise<void>;
}

export type SignInDecision =
  | { readonly allow: true; readonly reason: 'linked' | 'first_link' }
  | {
      readonly allow: false;
      readonly reason:
        | 'missing_claims' | 'invalid_tid' | 'issuer_tid_mismatch' | 'tenant_not_allowed'
        | 'missing_email' | 'unknown_user' | 'no_membership' | 'already_linked';
    };

export interface SignInInput {
  claims: Readonly<Record<string, unknown>>;
  provider: string;
  providerAccountId: string;
  store: SignInStore;
  /** Lowercase Entra tenant ids allowed to sign in (OQ-020 A). */
  allowedTenantIds: readonly string[];
}

export async function decideSignIn({ claims, provider, providerAccountId, store, allowedTenantIds }: SignInInput): Promise<SignInDecision> {
  if (!providerAccountId) return { allow: false, reason: 'missing_claims' };

  const issuer = validateEntraIssuer(claims);
  if (!issuer.ok) return { allow: false, reason: issuer.reason };
  if (!allowedTenantIds.includes(issuer.entraTenantId)) return { allow: false, reason: 'tenant_not_allowed' };

  if (await store.findUserIdByAccount(provider, providerAccountId)) return { allow: true, reason: 'linked' };

  const email = typeof claims['email'] === 'string' ? claims['email'].trim().toLowerCase() : '';
  if (!email) return { allow: false, reason: 'missing_email' };

  const user = await store.findUserByEmail(email);
  if (!user) return { allow: false, reason: 'unknown_user' };
  if (await store.hasLinkedIdentity(user.id)) return { allow: false, reason: 'already_linked' };
  if (!(await store.hasActiveMembership(user.id))) return { allow: false, reason: 'no_membership' };

  await store.linkIdentity({ userId: user.id, provider, providerAccountId });
  return { allow: true, reason: 'first_link' };
}
