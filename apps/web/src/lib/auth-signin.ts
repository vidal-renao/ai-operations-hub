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
 *
 * Spec 0011 (T-0701 task 4): an email that has a pending, unexpired invitation (matching `expected_entra_tid`
 * when set) is also admitted. The store accepts it transactionally (creates the user when missing, links the
 * identity, creates the membership). Invitations are evaluated on EVERY sign-in, so an already-linked user
 * invited to a second tenant receives it at the next login, matched by the stored hub.user email.
 */
import { validateEntraIssuer } from './auth-entra.js';

export interface SignInStore {
  findUserIdByAccount(provider: string, providerAccountId: string): Promise<string | null>;
  findUserByEmail(email: string): Promise<{ id: string } | null>;
  hasLinkedIdentity(userId: string): Promise<boolean>;
  hasActiveMembership(userId: string): Promise<boolean>;
  linkIdentity(input: { userId: string; provider: string; providerAccountId: string }): Promise<void>;
  /** Stored email of a hub.user (used to match invitations for already-linked users). */
  findUserEmail(userId: string): Promise<string | null>;
  /**
   * Accepts every applicable invitation for the email in one transaction per tenant: creates the user if
   * missing, links the identity if not linked yet, creates the membership. Never modifies an existing membership.
   */
  acceptInvitations(input: { email: string; entraTenantId: string; provider: string; providerAccountId: string }): Promise<AcceptInvitationsResult>;
}

export type AcceptBlocked =
  | 'none_found' | 'expired' | 'revoked' | 'tid_mismatch' | 'role_missing' | 'membership_exists' | 'identity_conflict';
export interface AcceptInvitationsResult {
  readonly accepted: number;
  /** Why nothing was accepted (null when something was). */
  readonly blocked: AcceptBlocked | null;
}

export type SignInDecision =
  | { readonly allow: true; readonly reason: 'linked' | 'first_link' }
  | {
      readonly allow: false;
      readonly reason:
        | 'missing_claims' | 'invalid_tid' | 'issuer_tid_mismatch' | 'tenant_not_allowed'
        | 'missing_email' | 'unknown_user' | 'no_membership' | 'already_linked'
        | 'invitation_expired' | 'invitation_revoked' | 'invitation_tid_mismatch' | 'invitation_unusable';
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

  const entraTenantId = issuer.entraTenantId;

  const linkedUserId = await store.findUserIdByAccount(provider, providerAccountId);
  if (linkedUserId) {
    const storedEmail = await store.findUserEmail(linkedUserId);
    if (storedEmail) await store.acceptInvitations({ email: storedEmail, entraTenantId, provider, providerAccountId });
    return { allow: true, reason: 'linked' };
  }

  const email = typeof claims['email'] === 'string' ? claims['email'].trim().toLowerCase() : '';
  if (!email) return { allow: false, reason: 'missing_email' };

  const user = await store.findUserByEmail(email);
  if (user && (await store.hasLinkedIdentity(user.id))) return { allow: false, reason: 'already_linked' };

  if (user && (await store.hasActiveMembership(user.id))) {
    await store.linkIdentity({ userId: user.id, provider, providerAccountId });
    await store.acceptInvitations({ email, entraTenantId, provider, providerAccountId });
    return { allow: true, reason: 'first_link' };
  }

  const accepted = await store.acceptInvitations({ email, entraTenantId, provider, providerAccountId });
  if (accepted.accepted > 0) return { allow: true, reason: 'first_link' };
  return { allow: false, reason: rejectionReason(accepted.blocked, user !== null) };
}

/** Login page; also Auth.js `pages.signIn`/`pages.error` (auth-handlers.ts), so the two cannot drift apart. */
export const LOGIN_PATH = '/login';

/**
 * Value for the Auth.js `signIn` callback (OQ-040 A). `true` allows; `false` ends in the generic
 * `AccessDenied` message; a string redirects. Only `missing_email` gets its own code, because the fix is
 * operational (set the user's `mail` attribute in Entra) and the generic text points the admin elsewhere.
 * Every other reason stays generic on purpose: it would tell a stranger why an account was refused.
 */
export function signInCallbackResult(decision: SignInDecision): boolean | string {
  if (decision.allow) return true;
  if (decision.reason === 'missing_email') return `${LOGIN_PATH}?error=MissingEmail`;
  return false;
}

function rejectionReason(blocked: AcceptBlocked | null, userExists: boolean): Extract<SignInDecision, { allow: false }>['reason'] {
  switch (blocked) {
    case 'expired': return 'invitation_expired';
    case 'revoked': return 'invitation_revoked';
    case 'tid_mismatch': return 'invitation_tid_mismatch';
    case 'role_missing':
    case 'membership_exists': return 'invitation_unusable';
    case 'identity_conflict': return 'already_linked';
    default: return userExists ? 'no_membership' : 'unknown_user';
  }
}
